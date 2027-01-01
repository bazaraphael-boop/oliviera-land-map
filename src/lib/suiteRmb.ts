import { parseRmbParts } from "@/lib/rmbSuite";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface GroupeDoublon {
  rmb: string;
  items: any[];
}

export interface EntreeRmb {
  num: number;
  rmbFormatted: string;
  isMissing: boolean;
  /** Le terrain principal d'abord, puis ses sous-parcelles (RMB 341/01, RMB 341/02…). */
  items: any[];
  doublons: GroupeDoublon[];
}

/** Au-delà, un numéro est presque toujours une faute de frappe. */
const NUMERO_MAX = 1000;
/** Un hectare compte 15 parcelles : un second nombre plus grand est une année (RMB 447/2026). */
const SOUS_NUMERO_MAX = 100;

const lire = (rmb?: string | null) => {
  const r = parseRmbParts(rmb);
  if (!r?.rootNum) return null;
  return { racine: r.rootNum, sous: r.subNum && r.subNum <= SOUS_NUMERO_MAX ? r.subNum : 0 };
};

const ecrire = (racine: number, sous: number) =>
  `RMB ${String(racine).padStart(3, "0")}${sous ? `/${String(sous).padStart(2, "0")}` : ""}`;

/**
 * Suite des numéros RMB, du 1 au plus grand.
 * « RMB 341/02 » est la 2e parcelle du RMB 341 : elle occupe le numéro 341, pas le 34102.
 */
export const construireSuite = (parcelles: any[], hectares: any[]): EntreeRmb[] => {
  const parNumero = new Map<number, { sous: number; item: any }[]>();
  const ranger = (item: any, type: "parcelle" | "hectare") => {
    const n = lire(item.rmb_number);
    if (!n || n.racine > NUMERO_MAX) return;
    const liste = parNumero.get(n.racine) ?? [];
    liste.push({ sous: n.sous, item: { ...item, _entityType: type } });
    parNumero.set(n.racine, liste);
  };
  hectares.forEach((h) => ranger(h, "hectare"));
  parcelles.forEach((p) => ranger(p, "parcelle"));

  const dernier = Math.max(0, ...parNumero.keys());
  return Array.from({ length: dernier }, (_, i) => {
    const num = i + 1;
    const liste = (parNumero.get(num) ?? []).sort((a, b) => a.sous - b.sous);
    const memes = new Map<number, any[]>();
    liste.forEach(({ sous, item }) => memes.set(sous, [...(memes.get(sous) ?? []), item]));
    return {
      num,
      rmbFormatted: ecrire(num, 0),
      isMissing: liste.length === 0,
      items: liste.map((l) => l.item),
      doublons: [...memes].filter(([, items]) => items.length > 1).map(([sous, items]) => ({ rmb: ecrire(num, sous), items })),
    };
  });
};

/** Vrai si deux écritures désignent le même numéro : « RMB 12 », « 012 » et « RMB-012 ». */
export const memeRmb = (a?: string | null, b?: string | null) => {
  const [x, y] = [lire(a), lire(b)];
  return Boolean(x && y && x.racine === y.racine && x.sous === y.sous);
};
