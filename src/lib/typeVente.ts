interface Vente {
  sale_type?: string | null;
  buyer_name?: string | null;
  status?: string | null;
}

/**
 * La vente « à titre gratuit » n'existe plus dans l'application. D'anciennes lignes la portent encore
 * sous le nom « onereux » : elles sont lues comme des ventes à renseigner, avec leur titulaire.
 * Leur montant repart de zéro, pour que les revenus ne changent pas avant la saisie du vrai prix.
 */
export const lireVentes = <T extends Vente>(lignes: T[] | null | undefined): T[] =>
  (lignes ?? []).map((l) => {
    if (!/^on[eé]reux$/i.test(l.sale_type?.trim() ?? "")) return l;
    const attribuee = Boolean(l.buyer_name?.trim()) || l.status === "vendu" || l.status === "sold";
    return attribuee
      ? { ...l, sale_type: "a_renseigner", payment_type: "total", prix: 0, amount_paid: 0, remaining_amount: 0 }
      : { ...l, sale_type: null };
  });
