import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileUp, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  classer, enVente, lireFichier,
  type Etat, type HectareExistant, type LigneClassee, type LigneFichier, type ParcelleExistante, type Terrain,
} from "@/lib/importClients";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

const PAR_PAGE = 1000;

/** Supabase limite chaque lecture à 1 000 lignes : on lit page par page pour ne manquer aucun terrain. */
const lireTout = async <T,>(table: "parcelles" | "hectares", colonnes: string): Promise<T[]> => {
  const tout: T[] = [];
  for (let debut = 0; ; debut += PAR_PAGE) {
    const { data, error } = await supabase.from(table).select(colonnes).order("id").range(debut, debut + PAR_PAGE - 1);
    if (error) throw error;
    tout.push(...((data ?? []) as unknown as T[]));
    if ((data ?? []).length < PAR_PAGE) return tout;
  }
};

const lireTerrains = async () => {
  // Hors connexion, l'application sert une liste ancienne et met les écritures en attente : risque de doublons.
  if (!navigator.onLine) throw new Error("L'import demande une connexion Internet. Reconnectez-vous puis réessayez.");
  const [parcelles, hectares] = await Promise.all([
    lireTout<ParcelleExistante>("parcelles", "id, numero, surface, hectare_id, rmb_number, status, buyer_name"),
    lireTout<HectareExistant>("hectares", "id, name, surface, purchase_type, rmb_number, status, buyer_name"),
  ]);
  return { parcelles, hectares };
};

const GROUPES: { etat: Etat; titre: string; aide: string }[] = [
  { etat: "nouveau", titre: "Prêts à inscrire", aide: "Décochez ceux que vous ne voulez pas inscrire." },
  { etat: "a_verifier", titre: "À vérifier", aide: "Cochez seulement s'il s'agit d'un nouvel achat." },
  { etat: "a_preciser", titre: "Terrain à préciser", aide: "Choisissez le terrain acheté pour pouvoir inscrire le client." },
  { etat: "conflit", titre: "Numéros en conflit", aide: "Ils ne seront pas inscrits. Corrigez le numéro dans le document ou dans la liste." },
  { etat: "deja_inscrit", titre: "Déjà inscrits", aide: "Rien à faire." },
];

const CHOIX: Record<string, Terrain> = {
  p1: { surface: 600, enHectares: false },
  p2: { surface: 1200, enHectares: false },
  p3: { surface: 1800, enHectares: false },
  demi: { surface: 5000, enHectares: true },
  ha: { surface: 10000, enHectares: true },
};

const texteSurface = (l: LigneClassee) =>
  l.surface === null ? "" : l.enHectares
    ? `${(l.surface / 10000).toLocaleString("fr-FR")} ha`
    : `${l.surface.toLocaleString("fr-FR")} m²`;

const ChoixTerrain = ({ ligne, onChoix }: { ligne: LigneClassee; onChoix: (t: Terrain) => void }) => {
  const [autre, setAutre] = useState(false);
  const [m2, setM2] = useState("");
  const valider = () => {
    const surface = Number(m2.replace(/\s/g, "").replace(",", "."));
    if (Number.isFinite(surface) && surface > 0) onChoix({ surface, enHectares: false });
  };
  if (autre) {
    return (
      <div className="flex gap-2">
        <Input autoFocus inputMode="decimal" className="h-10 w-28" placeholder="m²" aria-label={`Surface en m² de ${ligne.nom}`}
          value={m2} onChange={(e) => setM2(e.target.value)} onKeyDown={(e) => e.key === "Enter" && valider()} />
        <Button type="button" variant="outline" className="h-10" onClick={valider}>Valider</Button>
      </div>
    );
  }
  return (
    <Select onValueChange={(v) => (v === "autre" ? setAutre(true) : onChoix(CHOIX[v]))}>
      <SelectTrigger className="h-10 w-full sm:w-52" aria-label={`Terrain de ${ligne.nom}`}><SelectValue placeholder="Choisir le terrain" /></SelectTrigger>
      <SelectContent>
        <SelectItem value="p1">1 parcelle (600 m²)</SelectItem>
        <SelectItem value="p2">2 parcelles (1 200 m²)</SelectItem>
        <SelectItem value="p3">3 parcelles (1 800 m²)</SelectItem>
        <SelectItem value="demi">Demi-hectare</SelectItem>
        <SelectItem value="ha">1 hectare</SelectItem>
        <SelectItem value="autre">Autre surface</SelectItem>
      </SelectContent>
    </Select>
  );
};

/** Inscrit les clients du « Rapport des clients » de concession-doliveira.com, après contrôle des doublons. */
export const ImportClientsDialog = ({ open, onOpenChange, onSuccess }: Props) => {
  const queryClient = useQueryClient();
  const champ = useRef<HTMLInputElement>(null);
  const [fichier, setFichier] = useState<LigneFichier[] | null>(null);
  const [existants, setExistants] = useState<Awaited<ReturnType<typeof lireTerrains>>>({ parcelles: [], hectares: [] });
  const [terrains, setTerrains] = useState<Record<string, Terrain>>({});
  const [coches, setCoches] = useState<Record<string, boolean>>({});
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState("");

  const lignes = useMemo(
    () => (fichier ? classer(fichier, existants.parcelles, existants.hectares, terrains) : []),
    [fichier, existants, terrains],
  );
  const estChoisie = (l: LigneClassee) =>
    l.etat === "nouveau" ? coches[l.rmb] !== false : l.etat === "a_verifier" && coches[l.rmb] === true;
  const choisies = lignes.filter(estChoisie);

  const fermer = (ouvert: boolean) => {
    if (occupe) return;
    if (!ouvert) { setFichier(null); setTerrains({}); setCoches({}); setErreur(""); }
    onOpenChange(ouvert);
  };

  const ouvrirFichier = async (f?: File) => {
    if (!f) return;
    setOccupe(true);
    setErreur("");
    try {
      const lues = lireFichier(await f.text());
      setExistants(await lireTerrains());
      setTerrains({});
      setCoches({});
      setFichier(lues);
    } catch (e) {
      setErreur((e as Error)?.message || "Le fichier n'a pas pu être lu.");
    } finally {
      setOccupe(false);
      if (champ.current) champ.current.value = "";
    }
  };

  const inscrire = async () => {
    setOccupe(true);
    setErreur("");
    let inscrits = 0;
    try {
      // Un collègue a pu inscrire un client entre-temps : on compare de nouveau juste avant d'écrire.
      const aJour = await lireTerrains();
      const voulues = new Map(choisies.map((l) => [l.rmb, l.etat]));
      const sures = classer(fichier!, aJour.parcelles, aJour.hectares, terrains).filter((l) => voulues.get(l.rmb) === l.etat);

      const nouvelles = { parcelles: [] as object[], hectares: [] as object[] };
      for (const l of sures) {
        const { table, valeurs } = enVente(l);
        if (!l.terrainLibre) { nouvelles[table].push(valeurs); continue; }
        // Le terrain libre garde son nom et son hectare d'origine.
        const { numero: _numero, name: _name, hectare_id, ...vente } = valeurs as Record<string, unknown>;
        const { data, error } = await supabase.from(table).update({ ...vente, ...(hectare_id ? { hectare_id } : {}) } as never)
          .eq("id", l.terrainLibre.id).or("buyer_name.is.null,status.neq.vendu").select("id");
        if (error) throw error;
        if (!data?.length) throw new Error(`Le terrain ${l.rmb} n'a pas pu être attribué.`);
        inscrits += 1;
      }
      for (const table of ["parcelles", "hectares"] as const) {
        if (!nouvelles[table].length) continue;
        const { error } = await supabase.from(table).insert(nouvelles[table] as never);
        if (error) throw error;
        inscrits += nouvelles[table].length;
      }

      const ecartes = choisies.length - sures.length;
      toast.success(`${inscrits} ${inscrits > 1 ? "clients inscrits" : "client inscrit"}. Le prix reste à renseigner.`
        + (ecartes ? ` ${ecartes} écarté${ecartes > 1 ? "s" : ""} : la liste a changé entre-temps.` : ""));
      setFichier(null);
      onOpenChange(false);
    } catch (e) {
      const raison = (e as { message?: string })?.message ?? "";
      setErreur(`${inscrits ? `${inscrits} déjà inscrit${inscrits > 1 ? "s" : ""}, puis l'import s'est arrêté.` : "Aucun client n'a été inscrit."} ${
        /row-level security/i.test(raison) ? "Votre compte n'a pas le droit d'inscrire des ventes." : raison}`.trim());
      setExistants(await lireTerrains().catch(() => existants));
    } finally {
      setOccupe(false);
      if (inscrits) {
        for (const cle of ["acheteurs", "parcelles", "hectares", "existing-buyers-detection", "unified-dialog-hectares", "unified-dialog-parcelles"]) {
          void queryClient.invalidateQueries({ queryKey: [cle] });
        }
        onSuccess?.();
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={fermer}>
      <DialogContent className="flex max-h-[92vh] max-w-3xl flex-col gap-4 p-4 sm:p-6">
        <DialogHeader className="text-left">
          <DialogTitle>Importer des clients</DialogTitle>
          <DialogDescription>
            {fichier
              ? "Rien n'est inscrit tant que vous n'avez pas validé en bas."
              : "Sur concession-doliveira.com, ouvrez « Rapport des clients », téléchargez le fichier, puis choisissez-le ici."}
          </DialogDescription>
        </DialogHeader>

        <input ref={champ} type="file" accept=".csv,text/csv" className="hidden" aria-label="Fichier du rapport des clients"
          onChange={(e) => void ouvrirFichier(e.target.files?.[0])} />
        {erreur && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm">{erreur}</p>}

        {!fichier ? (
          <Button type="button" className="h-11 self-start" disabled={occupe} onClick={() => champ.current?.click()}>
            {occupe ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <FileUp className="mr-2 h-4 w-4" />}
            {occupe ? "Comparaison avec la liste…" : "Choisir le fichier"}
          </Button>
        ) : (
          <>
            <div className="-mx-1 min-h-0 flex-1 space-y-6 overflow-y-auto px-1">
              {lignes.length === 0 && <p className="py-6 text-center text-muted-foreground">Aucun document avec un numéro RMB dans ce fichier.</p>}
              {GROUPES.map(({ etat, titre, aide }) => {
                const groupe = lignes.filter((l) => l.etat === etat);
                if (!groupe.length) return null;
                const cochable = etat === "nouveau" || etat === "a_verifier";
                return (
                  <section key={etat} aria-label={titre}>
                    <h3 className="font-semibold">{titre} ({groupe.length})</h3>
                    <p className="mb-2 text-sm text-muted-foreground">{aide}</p>
                    <ul className="divide-y divide-border rounded-md border border-border">
                      {groupe.map((l) => (
                        <li key={l.rmb} className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                          <label className={`flex min-w-0 items-start gap-3 ${cochable ? "cursor-pointer" : ""}`}>
                            {cochable && (
                              <Checkbox className="mt-1" checked={estChoisie(l)} disabled={occupe}
                                onCheckedChange={(v) => setCoches((c) => ({ ...c, [l.rmb]: v === true }))} />
                            )}
                            <span className="min-w-0">
                              <span className="block break-words font-medium">{l.nom}</span>
                              <span className="block text-sm text-muted-foreground">
                                {[l.rmb, texteSurface(l), l.activite, l.date].filter(Boolean).join(", ")}
                              </span>
                              {l.explication && etat !== "a_preciser" && etat !== "deja_inscrit" && <span className="block text-sm">{l.explication}</span>}
                            </span>
                          </label>
                          {etat === "a_preciser" && <ChoixTerrain ligne={l} onChoix={(t) => setTerrains((x) => ({ ...x, [l.rmb]: t }))} />}
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" className="h-11" disabled={occupe} onClick={() => champ.current?.click()}>Changer de fichier</Button>
              <Button type="button" className="h-11" disabled={occupe || choisies.length === 0} onClick={() => void inscrire()}>
                {occupe && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {choisies.length === 0 ? "Aucun client choisi" : `Inscrire ${choisies.length} client${choisies.length > 1 ? "s" : ""}`}
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
};
