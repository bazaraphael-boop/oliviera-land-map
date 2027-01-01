import { Chiffres } from "@/components/Chiffres";

interface BuyerStatsCardsProps {
  totalAcheteurs: number;
  totalRevenu: number;
  totalParcelles: number;
  totalHectares: number;
  missingDocsCount?: number;
  onFilterMissingDocs?: () => void;
}

/**
 * Bandeau de statistiques compact et sobre (une seule ligne, sans couleurs vives).
 * Le compteur "sans document" est géré par les filtres, il n'est donc plus dupliqué ici.
 */
export function BuyerStatsCards({
  totalAcheteurs,
  totalRevenu,
  totalParcelles,
  totalHectares,
}: BuyerStatsCardsProps) {
  return (
    <Chiffres chiffres={[
      { titre: "Acheteurs", valeur: totalAcheteurs.toLocaleString("fr-FR") },
      { titre: "Revenus", valeur: `${totalRevenu.toLocaleString("fr-FR")} USD` },
      { titre: "Parcelles", valeur: totalParcelles.toLocaleString("fr-FR") },
      { titre: "Hectares", valeur: Number(totalHectares.toFixed(2)).toLocaleString("fr-FR") },
    ]} />
  );
}
