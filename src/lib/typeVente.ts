export type Mode = "normal" | "onereux" | "a_renseigner";

interface Vente {
  sale_type?: string | null;
  payment_type?: string | null;
  prix?: number | null;
  buyer_name?: string | null;
  status?: string | null;
}

/** Mode d'acquisition d'un terrain vendu. Sans information, la vente reste à renseigner. */
export const modeDe = (v: Pick<Vente, "sale_type">): Mode =>
  v.sale_type === "normal" || v.sale_type === "onereux" ? v.sale_type : "a_renseigner";

/** Aucun montant à enregistrer : vente à renseigner, ou terrain à titre onéreux sans prix. */
export const sansPrix = (mode: string, prix: number) => mode === "a_renseigner" || (mode === "onereux" && !(prix > 0));

/**
 * Type de paiement à enregistrer. Un terrain à titre onéreux sans prix n'a pas de paiement : la case
 * reste vide, et c'est ce qui le distingue des anciennes lignes « onereux » (voir lireVentes).
 */
export const typePaiement = (mode: string, prix: number, choisi: string): string | null =>
  mode === "a_renseigner" ? "total" : sansPrix(mode, prix) ? null : choisi;

/**
 * Avant janvier 2027, « onereux » désignait les ventes gratuites, toujours enregistrées sans prix et avec
 * un type de paiement. Ces lignes sont lues comme des ventes à renseigner, avec leur titulaire, jusqu'à
 * ce que quelqu'un choisisse leur vrai mode d'acquisition.
 */
export const lireVentes = <T extends Vente>(lignes: T[] | null | undefined): T[] =>
  (lignes ?? []).map((l) => {
    if (l.sale_type !== "onereux") return l;
    const attribuee = Boolean(l.buyer_name?.trim()) || l.status === "vendu" || l.status === "sold";
    if (!attribuee) return { ...l, sale_type: null };
    return Number(l.prix) > 0 || !l.payment_type ? l : { ...l, sale_type: "a_renseigner" };
  });
