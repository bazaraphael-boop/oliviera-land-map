/** Midi, heure locale : le jour choisi reste le même dans tous les fuseaux horaires. */
export const dateDuVersement = (jour: string) => new Date(`${jour}T12:00:00`).toISOString();

/** Vente réglée en plusieurs fois, ou qui n'est pas encore soldée. */
export const estEchelonnee = (v: { payment_type?: string | null; remaining_amount?: number | null }) =>
  v.payment_type === "partiel" || Number(v.remaining_amount || 0) > 0;
