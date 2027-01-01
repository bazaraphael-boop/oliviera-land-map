import { hectareCapacity } from "@/lib/hectareCapacity";
import { areRmbConflicting, parseRmbParts } from "@/lib/rmbSuite";

/** Une vente lue dans le fichier « Rapport des clients » de concession-doliveira.com. */
export interface LigneFichier {
  nom: string;
  rmb: string;
  surface: number | null;
  enHectares: boolean;
  activite: string;
  date: string;
  reference: string;
}

export interface ParcelleExistante {
  id: string;
  numero: string;
  surface: number | null;
  hectare_id: string | null;
  rmb_number: string | null;
  status: string | null;
  buyer_name: string | null;
}

export interface HectareExistant {
  id: string;
  name: string;
  surface: number | null;
  purchase_type: string | null;
  rmb_number: string | null;
  status: string | null;
  buyer_name: string | null;
}

export type Etat = "nouveau" | "a_verifier" | "a_preciser" | "deja_inscrit" | "conflit";

export interface LigneClassee extends LigneFichier {
  etat: Etat;
  explication: string;
  /** Terrain non vendu portant déjà ce numéro : il est complété au lieu d'être créé en double. */
  terrainLibre: { table: "parcelles" | "hectares"; id: string } | null;
  /** Hectare d'accueil d'une sous-parcelle (RMB 341/02 → hectare RMB 341). */
  hectareId: string | null;
}

export type Terrain = { surface: number; enHectares: boolean };

const normaliser = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Compare deux noms sans tenir compte de l'ordre, des accents ni des majuscules. */
export const memePersonne = (a: string, b: string) => {
  const mots = (s: string) => new Set(normaliser(s).split(" ").filter(Boolean));
  const [x, y] = [mots(a), mots(b)];
  const [petit, grand] = x.size <= y.size ? [x, y] : [y, x];
  if (petit.size === 0) return false;
  if (petit.size === 1 && grand.size > 1) return false;
  return [...petit].every((m) => grand.has(m));
};

/** Découpe un CSV en lignes et cellules, guillemets et retours à la ligne compris. */
const decouper = (texte: string, sep: string) => {
  const rangs: string[][] = [[""]];
  let cite = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    const rang = rangs[rangs.length - 1];
    if (cite) {
      if (c !== '"') rang[rang.length - 1] += c;
      else if (texte[i + 1] === '"') { rang[rang.length - 1] += '"'; i++; }
      else cite = false;
    } else if (c === '"') cite = true;
    else if (c === sep) rang.push("");
    else if (c === "\n") rangs.push([""]);
    else if (c !== "\r") rang[rang.length - 1] += c;
  }
  return rangs.filter((r) => r.some((v) => v.trim()));
};

export const lireFichier = (contenu: string): LigneFichier[] => {
  const texte = contenu.replace(/^\uFEFF/, "");
  const entete = texte.split(/\r?\n/, 1)[0] ?? "";
  const rangs = decouper(texte, entete.split(";").length >= entete.split(",").length ? ";" : ",");
  const titres = (rangs.shift() ?? []).map(normaliser);
  const colonne = (debut: string) => titres.findIndex((t) => t.startsWith(debut));
  const iNom = colonne("nom");
  const iRmb = colonne("numero rmb");
  if (iNom < 0 || iRmb < 0) {
    throw new Error("Ce fichier n'a pas les colonnes « Nom » et « Numéro RMB ». Choisissez le fichier du Rapport des clients.");
  }
  const lire = (r: string[], i: number) => (i < 0 ? "" : (r[i] ?? "").trim().replace(/^'(?=[=+\-@])/, ""));
  const [iSurface, iTerrain, iActivite, iDate, iReference] =
    ["surface", "terrain", "activite", "date", "reference"].map(colonne);
  return rangs.map((r) => {
    const surface = Number(lire(r, iSurface).replace(/\s/g, "").replace(",", "."));
    return {
      nom: lire(r, iNom),
      rmb: lire(r, iRmb),
      surface: Number.isFinite(surface) && surface > 0 ? surface : null,
      enHectares: /\d\s*(ha\b|hectares?)/i.test(lire(r, iTerrain)),
      activite: lire(r, iActivite),
      date: lire(r, iDate),
      reference: lire(r, iReference),
    };
  });
};

const vendu = (t: { status: string | null; buyer_name: string | null }) =>
  (t.status === "vendu" || t.status === "sold") && Boolean(t.buyer_name?.trim());

// Dans un hectare, « 5 » désigne la 5e parcelle et non le RMB 005.
const rmbParcelle = (p: ParcelleExistante) =>
  p.rmb_number?.trim() || (!p.hectare_id || /rmb|\//i.test(p.numero) ? p.numero : "");
const rmbHectare = (h: HectareExistant) => h.rmb_number?.trim() || h.name;

const places = (surface: number | null) => Math.max(1, Math.ceil(Number(surface || 600) / 600));

/**
 * Compare le fichier aux terrains déjà inscrits. Rien n'est écrit ici.
 * `terrains` contient les surfaces choisies à l'écran, par numéro RMB.
 */
export const classer = (
  lignes: LigneFichier[],
  parcelles: ParcelleExistante[],
  hectares: HectareExistant[],
  terrains: Record<string, Terrain> = {},
): LigneClassee[] => {
  // Plusieurs documents peuvent porter le même RMB : une seule vente par numéro.
  const ventes: LigneFichier[] = [];
  const disputes = new Map<LigneFichier, string>();
  for (const l of lignes) {
    if (!l.nom || !parseRmbParts(l.rmb)?.rootNum) continue;
    const deja = ventes.find((v) => areRmbConflicting(v.rmb, l.rmb));
    if (!deja) { ventes.push({ ...l }); continue; }
    if (!memePersonne(deja.nom, l.nom)) disputes.set(deja, l.nom);
    else if (deja.surface === null && l.surface !== null) Object.assign(deja, { surface: l.surface, enHectares: l.enHectares });
  }

  const occupation = new Map<string, number>();
  for (const p of parcelles) {
    if (p.hectare_id) occupation.set(p.hectare_id, (occupation.get(p.hectare_id) ?? 0) + places(p.surface));
  }

  return ventes.map((v): LigneClassee => {
    const ligne = { ...v, ...terrains[v.rmb] };
    const rendre = (etat: Etat, explication: string, plus: Partial<LigneClassee> = {}): LigneClassee =>
      ({ ...ligne, etat, explication, terrainLibre: null, hectareId: null, ...plus });

    const autre = disputes.get(v);
    if (autre) return rendre("conflit", `Le fichier donne aussi ce numéro à ${autre}`);

    const memesParcelles = parcelles.filter((p) => areRmbConflicting(ligne.rmb, rmbParcelle(p)));
    const memesHectares = hectares.filter((h) => areRmbConflicting(ligne.rmb, rmbHectare(h)));
    const occupants = [...memesParcelles, ...memesHectares].filter(vendu).map((t) => t.buyer_name!.trim());
    if (occupants.some((o) => memePersonne(o, ligne.nom))) return rendre("deja_inscrit", "Ce numéro est déjà à son nom");
    if (occupants.length) return rendre("conflit", `Numéro déjà attribué à ${occupants[0]}`);

    if (ligne.surface === null) return rendre("a_preciser", "Le document n'indique pas le terrain");

    const racine = parseRmbParts(ligne.rmb)!;
    let hectareId: string | null = null;
    if (racine.subNum !== null && !ligne.enHectares) {
      const accueils = hectares.filter((h) => {
        const r = parseRmbParts(rmbHectare(h));
        return r?.rootNum === racine.rootNum && r.subNum === null;
      });
      if (accueils.length === 1) {
        const libre = memesParcelles.find((p) => p.hectare_id === accueils[0].id);
        const total = (occupation.get(accueils[0].id) ?? 0) - (libre ? places(libre.surface) : 0) + places(ligne.surface);
        if (total > hectareCapacity(accueils[0])) return rendre("conflit", `L'hectare ${rmbHectare(accueils[0])} est complet`);
        occupation.set(accueils[0].id, total);
        hectareId = accueils[0].id;
      }
    }

    const libre = ligne.enHectares ? memesHectares[0] : memesParcelles[0];
    const terrainLibre = libre ? { table: ligne.enHectares ? "hectares" as const : "parcelles" as const, id: libre.id } : null;
    const connus = [
      ...parcelles.filter((p) => vendu(p) && memePersonne(p.buyer_name!, ligne.nom)).map((p) => rmbParcelle(p) || p.numero),
      ...hectares.filter((h) => vendu(h) && memePersonne(h.buyer_name!, ligne.nom)).map(rmbHectare),
    ];
    if (connus.length) {
      const liste = [...new Set(connus)];
      return rendre("a_verifier", `Client déjà inscrit avec ${liste.slice(0, 3).join(", ")}${liste.length > 3 ? "…" : ""}`, { terrainLibre, hectareId });
    }
    return rendre("nouveau", terrainLibre ? "Ce terrain libre sera attribué" : "", { terrainLibre, hectareId });
  });
};

/** Ligne à enregistrer. Le prix n'est pas dans le document : la vente reste « à renseigner », comme au guichet unique. */
export const enVente = (l: LigneClassee) => {
  const commun = {
    status: "vendu",
    buyer_name: l.nom,
    rmb_number: l.rmb,
    sale_type: null,
    prix: 0,
    payment_type: "total",
    amount_paid: 0,
    remaining_amount: 0,
    sale_date: null,
  };
  if (!l.enHectares) {
    return { table: "parcelles" as const, valeurs: { ...commun, numero: l.rmb, surface: l.surface!, hectare_id: l.hectareId, purchase_type: "parcelle" } };
  }
  const surface = Math.round(l.surface!) / 10000;
  return {
    table: "hectares" as const,
    valeurs: { ...commun, name: l.rmb, surface, purchase_type: surface >= 0.49 && surface <= 0.51 ? "demi-hectare" : "hectare" },
  };
};
