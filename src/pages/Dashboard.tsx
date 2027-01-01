import { lireVentes } from "@/lib/typeVente";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { getCurrentUser } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Download, PlusCircle } from "lucide-react";
import { toast } from "sonner";
import PageHeader from "@/components/PageHeader";
import { Chiffres } from "@/components/Chiffres";
import DashboardSidebar from "@/components/DashboardSidebar";
import { jsPDF } from "jspdf";
import headerImage from "@/assets/en_tete_concession_manuel.jpg";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { UnifiedLandSaleDialog } from "@/components/UnifiedLandSaleDialog";
import { RecentActivityFeed } from "@/components/RecentActivityFeed";

const Dashboard = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [canViewRevenue, setCanViewRevenue] = useState(false);
  const [showUnifiedSaleDialog, setShowUnifiedSaleDialog] = useState(false);
  const [stats, setStats] = useState({
    totalRevenue: 0,
    salesRate: 0,
    averagePrice: 0,
    available: 0,
    totalParcelles: 0,
    soldParcelles: 0,
    // Quotas consolidés fonciers (1 ha = 15 parcelles)
    directSoldHectares: 0,
    directSoldHectaresCount: 0,
    parcellesSoldInHectares: 0,
    soldParcellesCount: 0,
    totalHectaresEpuises: 0,
    totalQuotasEpuisesParcelles: 0,
    totalHectaresConcession: 0,
    totalCapacityParcelles: 0,
    remainingHectares: 0,
    remainingParcelles: 0,
    rateEpuisement: 0,
  });
  const [monthlyData, setMonthlyData] = useState<Array<{ month: string; ventes: number; revenus: number }>>([]);
  const [hectareStats, setHectareStats] = useState<Array<{ id: string; name: string; revenue: number; salesRate: number }>>([]);
  
  const [hectaresList, setHectaresList] = useState<any[]>([]);
  const [allParcellesList, setAllParcellesList] = useState<any[]>([]);

  useEffect(() => {
    checkUser();
  }, []);

  const checkUser = async () => {
    try {
      const { data: { user }, error: userError } = await getCurrentUser();
      
      if (userError || !user) {
        navigate("/login");
        return;
      }

      setUser(user);

      // Vérifier la permission de voir les revenus
      const { data: hasPermission } = await supabase.rpc("has_permission", {
        _user_id: user.id,
        _permission_code: "view_total_revenue",
      });
      setCanViewRevenue(hasPermission || false);

      // Récupérer le profil
      const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .single();

      if (!profileError && profileData) {
        setProfile(profileData);
      }

      // Charger les statistiques
      await loadStats();
    } catch (error) {
      console.error("Erreur:", error);
      navigate("/login");
    } finally {
      setLoading(false);
    }
  };

  const loadStats = async () => {
    try {
      // Récupérer toutes les parcelles
      const { data: lignesParcelles, error: parcellesError } = await supabase
        .from("parcelles")
        .select("*");

      if (parcellesError) throw parcellesError;

      // Récupérer tous les hectares
      const { data: lignesHectares, error: hectaresError } = await supabase
        .from("hectares")
        .select("*");

      if (hectaresError) throw hectaresError;

      // Récupérer les données cadastrales des sites
      const { data: sites } = await (supabase as any)
        .from("sites")
        .select("id, name, surface_totale");

      const parcelles = lireVentes(lignesParcelles);
      const hectares = lireVentes(lignesHectares);

      setHectaresList(hectares);
      setAllParcellesList(parcelles);

      const PARCELLES_PER_HA = 15;

      // Calculer les statistiques globales (avec règle 1 ha = 15 parcelles)
      const soldParcelles = parcelles?.filter(p => p.status === "vendu") || [];
      const availableParcelles = parcelles?.filter(p => p.status === "disponible") || [];
      const soldHectares = hectares?.filter(h => h.status === "sold" || h.status === "vendu") || [];

      // 1. Calcul des hectares vendus directement
      let directSoldHectares = 0;
      soldHectares.forEach(h => {
        const raw = Number(h.surface || 1);
        const inHa = raw >= 100 ? raw / 10000 : raw;
        directSoldHectares += inHa;
      });
      const directSoldHectaresCount = soldHectares.length;
      const directSoldParcellesEquiv = directSoldHectares * PARCELLES_PER_HA;

      // 2. Calcul des parcelles vendues (hors hectares déjà vendus en bloc pour éviter tout double décompte)
      const soldHectareIds = new Set(soldHectares.map(h => h.id));
      const independentSoldParcelles = soldParcelles.filter(p => !p.hectare_id || !soldHectareIds.has(p.hectare_id));
      
      const soldParcellesCount = independentSoldParcelles.reduce((sum, p) => 
        sum + Math.max(1, Math.ceil(Number(p.surface || 600) / 600)), 0
      );
      const parcellesSoldInHectares = soldParcellesCount / PARCELLES_PER_HA;

      // 3. Quota compilé total réel épuisé (Règle d'or : 1 ha = 15 parcelles)
      const totalHectaresEpuises = Math.round((directSoldHectares + parcellesSoldInHectares) * 1000) / 1000;
      const totalQuotasEpuisesParcelles = Math.round(directSoldParcellesEquiv + soldParcellesCount);

      // 4. Capacité globale de la concession
      const sitesTotalHa = sites?.reduce((sum: number, s: any) => sum + Number(s.surface_totale || 0), 0) || 0;
      const registeredHectaresHa = hectares?.reduce((sum, h) => {
        const raw = Number(h.surface || 1);
        const inHa = raw >= 100 ? raw / 10000 : raw;
        return sum + inHa;
      }, 0) || 0;

      const totalHectaresConcession = sitesTotalHa > 0 
        ? sitesTotalHa 
        : (registeredHectaresHa > 0 ? registeredHectaresHa : Math.max(totalHectaresEpuises, 25));

      const totalCapacityParcelles = Math.round(totalHectaresConcession * PARCELLES_PER_HA);
      const remainingHectares = Math.max(0, Math.round((totalHectaresConcession - totalHectaresEpuises) * 1000) / 1000);
      const remainingParcelles = Math.max(0, totalCapacityParcelles - totalQuotasEpuisesParcelles);
      const rateEpuisement = totalHectaresConcession > 0 
        ? Math.min(100, (totalHectaresEpuises / totalHectaresConcession) * 100) 
        : 0;
      
      // Calculer le revenu total en excluant les ventes onéreuses
      const totalRevenue = soldParcelles.reduce((sum, p) => {
        return sum + (Number(p.amount_paid || p.prix));
      }, 0) + soldHectares.reduce((sum, h) => {
        return sum + (Number(h.amount_paid || h.prix));
      }, 0);

      const totalParcelles = parcelles?.reduce((sum, p) => sum + Math.max(1, Math.ceil(Number(p.surface || 600) / 600)), 0) || 0;
      const availableCount = availableParcelles.reduce((sum, p) => sum + Math.max(1, Math.ceil(Number(p.surface || 600) / 600)), 0);

      const averagePrice = totalParcelles > 0
        ? parcelles.reduce((sum, p) => sum + Number(p.prix), 0) / totalParcelles
        : 0;
      const salesRate = rateEpuisement;

      setStats({
        totalRevenue,
        salesRate,
        averagePrice,
        available: availableCount,
        totalParcelles,
        soldParcelles: soldParcellesCount + soldHectares.length,
        directSoldHectares,
        directSoldHectaresCount,
        parcellesSoldInHectares,
        soldParcellesCount,
        totalHectaresEpuises,
        totalQuotasEpuisesParcelles,
        totalHectaresConcession,
        totalCapacityParcelles,
        remainingHectares,
        remainingParcelles,
        rateEpuisement,
      });

      // Calculer les données mensuelles
      const salesByMonth = new Map<string, { ventes: number; revenus: number }>();
      
      soldParcelles.forEach(p => {
        if (p.sale_date) {
          const date = new Date(p.sale_date);
          const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
          const existing = salesByMonth.get(monthKey) || { ventes: 0, revenus: 0 };
          salesByMonth.set(monthKey, {
            ventes: existing.ventes + 1,
            revenus: existing.revenus + (Number(p.amount_paid || p.prix))
          });
        }
      });

      soldHectares.forEach(h => {
        if (h.sale_date) {
          const date = new Date(h.sale_date);
          const monthKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
          const existing = salesByMonth.get(monthKey) || { ventes: 0, revenus: 0 };
          salesByMonth.set(monthKey, {
            ventes: existing.ventes + 1,
            revenus: existing.revenus + (Number(h.amount_paid || h.prix))
          });
        }
      });

      const monthlyDataArray = Array.from(salesByMonth.entries())
        .map(([monthKey, data]) => {
          const [year, month] = monthKey.split('-');
          const monthNames = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jul', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'];
          return {
            month: `${monthNames[parseInt(month) - 1]} ${year}`,
            ventes: data.ventes,
            revenus: data.revenus,
            sortKey: monthKey
          };
        })
        .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
        .slice(-12);

      setMonthlyData(monthlyDataArray);

      // Calculer les statistiques par hectare
      const hectareStatsData = hectares?.map(hectare => {
        const hectareParcelles = parcelles?.filter(p => p.hectare_id === hectare.id) || [];
        const soldInHectare = hectareParcelles.filter(p => p.status === "vendu");
        const totalInHectare = hectareParcelles.reduce((sum, p) => sum + Math.max(1, Math.ceil(Number(p.surface || 600) / 600)), 0);
        const soldCountInHectare = soldInHectare.reduce((sum, p) => sum + Math.max(1, Math.ceil(Number(p.surface || 600) / 600)), 0);
        const revenueInHectare = soldInHectare.reduce((sum, p) => sum + (Number(p.amount_paid || p.prix)), 0);
        const salesRateInHectare = totalInHectare > 0
          ? (soldCountInHectare / totalInHectare) * 100
          : 0;

        return {
          id: hectare.id,
          name: hectare.name,
          revenue: revenueInHectare,
          salesRate: salesRateInHectare,
        };
      }) || [];

      setHectareStats(hectareStatsData.filter(h => h.revenue > 0).sort((a, b) => b.revenue - a.revenue));
    } catch (error) {
      console.error("Erreur stats:", error);
    }
  };

  const handleExportReport = () => {
    try {
      const pdf = new jsPDF();
      
      // Ajouter l'en-tête image avec proportions originales
      pdf.addImage(headerImage, 'JPEG', 0, 0, 210, 30);
      
      let yPos = 40;
      
      // Titre
      pdf.setFontSize(16);
      pdf.setFont("helvetica", "bold");
      pdf.text("RAPPORT TABLEAU DE BORD", 105, yPos, { align: "center" });
      yPos += 10;
      
      pdf.setFontSize(10);
      pdf.setFont("helvetica", "normal");
      pdf.text(`Date: ${new Date().toLocaleDateString('fr-FR')}`, 105, yPos, { align: "center" });
      yPos += 15;
      
      // Statistiques
      pdf.setFontSize(14);
      pdf.setFont("helvetica", "bold");
      pdf.text("STATISTIQUES", 20, yPos);
      yPos += 8;
      
      pdf.setFontSize(10);
      pdf.setFont("helvetica", "normal");
      const statsData = [
        ...(canViewRevenue ? [`Revenus Total: ${stats.totalRevenue.toFixed(0)} USD`] : []),
        `Taux d'Épuisement Foncier: ${stats.rateEpuisement.toFixed(1)}% (${stats.totalHectaresEpuises.toFixed(2)} ha / ${stats.totalHectaresConcession.toFixed(2)} ha)`,
        `Règle de conversion: 1 Hectare = 15 Parcelles`,
        `Hectares vendus directs: ${stats.directSoldHectares.toFixed(2)} ha (${stats.directSoldHectaresCount} vente(s), soit ${(stats.directSoldHectares * 15).toFixed(1)} parcelles équiv.)`,
        `Parcelles vendues: ${stats.soldParcellesCount} parcelles (soit ${stats.parcellesSoldInHectares.toFixed(2)} ha)`,
        `Total Quotas Épuisés: ${stats.totalQuotasEpuisesParcelles} parcelles consommées (${stats.totalHectaresEpuises.toFixed(2)} ha réels)`,
        `Terres Disponibles Restantes: ${stats.remainingHectares.toFixed(2)} ha (~${stats.remainingParcelles} parcelles)`,
        `Prix Moyen: ${stats.averagePrice.toFixed(0)} USD / parcelle`,
      ];
      
      statsData.forEach(stat => {
        pdf.text(`• ${stat}`, 25, yPos);
        yPos += 6;
      });
      
      // Footer
      pdf.setFontSize(8);
      pdf.setFont("helvetica", "italic");
      pdf.text("Rapport généré automatiquement", 105, 285, { align: "center" });
      
      pdf.save(`tableau-bord-${new Date().toISOString().split('T')[0]}.pdf`);
      
      toast.success("Rapport PDF téléchargé avec succès");
    } catch (error) {
      console.error("Erreur export:", error);
      toast.error("Erreur lors de l'export du rapport");
    }
  };

  const exportMonthlyPDF = async (monthKey: string) => {
    try {
      const monthNames = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
      const [year, month] = monthKey.split('-');
      const monthLabel = `${monthNames[parseInt(month) - 1]} ${year}`;

      const filterMonth = <T extends { sale_date?: string | null }>(items: T[]): T[] => {
        return items.filter(item => {
          if (!item.sale_date) return false;
          const d = new Date(item.sale_date);
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` === monthKey;
        });
      };

      const parcelles = lireVentes((await supabase.from("parcelles").select("*, hectares(id, name)")).data);
      const hectares = lireVentes((await supabase.from("hectares").select("*")).data);

      const soldParcelles = filterMonth(parcelles?.filter(p => p.status === "vendu") || []);
      const soldHectares = filterMonth(hectares?.filter(h => h.status === "sold" || h.status === "vendu") || []);

      const totalRevenue = soldParcelles.reduce((s, p) => s + (Number(p.amount_paid || p.prix)), 0)
        + soldHectares.reduce((s, h) => s + (Number(h.amount_paid || h.prix)), 0);

      const formatPrice = (price: number) => price.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");

      const pdf = new jsPDF();
      const img = new Image();
      img.src = headerImage;
      await new Promise((resolve) => { img.onload = resolve; });
      const pdfWidth = 210;
      const imgRatio = img.height / img.width;
      const headerHeight = Math.min(pdfWidth * imgRatio, 40);
      const imgWidth = headerHeight / imgRatio;
      const imgX = (pdfWidth - imgWidth) / 2;
      pdf.addImage(headerImage, 'JPEG', imgX, 5, imgWidth, headerHeight);

      let yPos = headerHeight + 15;

      pdf.setFontSize(16);
      pdf.setFont("helvetica", "bold");
      pdf.setTextColor(30, 60, 110);
      pdf.text(`RAPPORT DES VENTES - ${monthLabel.toUpperCase()}`, 105, yPos, { align: "center" });
      yPos += 8;
      pdf.setFontSize(10);
      pdf.setFont("helvetica", "normal");
      pdf.setTextColor(100, 100, 100);
      pdf.text(`Généré le ${new Date().toLocaleDateString('fr-FR')}`, 105, yPos, { align: "center" });
      pdf.setTextColor(0, 0, 0);
      yPos += 12;

      pdf.setDrawColor(30, 60, 110);
      pdf.setLineWidth(0.5);
      pdf.line(20, yPos, 190, yPos);
      yPos += 10;

      pdf.setFontSize(13);
      pdf.setFont("helvetica", "bold");
      pdf.text("RÉSUMÉ DU MOIS", 20, yPos);
      yPos += 10;

      const summaryData = [
        ["Nombre de ventes (parcelles)", `${soldParcelles.length}`],
        ["Nombre de ventes (hectares)", `${soldHectares.length}`],
        ["Total ventes", `${soldParcelles.length + soldHectares.length}`],
        ["Revenus total", `${formatPrice(totalRevenue)} USD`],
      ];

      pdf.setFontSize(10);
      summaryData.forEach(([label, value]) => {
        pdf.setFillColor(245, 247, 250);
        pdf.roundedRect(20, yPos - 4, 170, 10, 2, 2, 'F');
        pdf.setFont("helvetica", "normal");
        pdf.text(label, 25, yPos + 2);
        pdf.setFont("helvetica", "bold");
        pdf.text(value, 185, yPos + 2, { align: "right" });
        yPos += 12;
      });

      yPos += 5;

      if (soldParcelles.length > 0) {
        pdf.setFontSize(13);
        pdf.setFont("helvetica", "bold");
        pdf.text("DÉTAIL DES VENTES - PARCELLES", 20, yPos);
        yPos += 8;
        const colWidths = [40, 35, 50, 45];
        const headers = ["Parcelle", "Hectare", "Acheteur", "Montant (USD)"];
        pdf.setFontSize(9);
        pdf.setFont("helvetica", "bold");
        pdf.setFillColor(30, 60, 110);
        pdf.setTextColor(255, 255, 255);
        let cx = 20;
        headers.forEach((h, i) => { pdf.setFillColor(30, 60, 110); pdf.rect(cx, yPos, colWidths[i], 8, 'F'); pdf.text(h, cx + 2, yPos + 5.5); cx += colWidths[i]; });
        yPos += 8;
        pdf.setTextColor(0, 0, 0);
        pdf.setFont("helvetica", "normal");
        soldParcelles.forEach((p, idx) => {
          if (yPos > 270) { pdf.addPage(); yPos = 20; }
          pdf.setFillColor(idx % 2 === 0 ? 250 : 255, idx % 2 === 0 ? 250 : 255, idx % 2 === 0 ? 250 : 255);
          cx = 20;
          colWidths.forEach(w => { pdf.rect(cx, yPos, w, 8, 'FD'); cx += w; });
          pdf.text(p.numero.substring(0, 15), 22, yPos + 5.5);
          pdf.text(((p.hectares as any)?.name || "N/A").substring(0, 12), 62, yPos + 5.5);
          pdf.text((p.buyer_name || "N/A").substring(0, 20), 97, yPos + 5.5);
          pdf.text(formatPrice(Number(p.amount_paid || p.prix)), 127, yPos + 5.5);
          yPos += 8;
        });
        yPos += 8;
      }

      if (soldHectares.length > 0) {
        if (yPos > 240) { pdf.addPage(); yPos = 20; }
        pdf.setFontSize(13);
        pdf.setFont("helvetica", "bold");
        pdf.text("DÉTAIL DES VENTES - HECTARES", 20, yPos);
        yPos += 8;
        const colWidths = [55, 50, 65];
        const headers = ["Hectare", "Acheteur", "Montant (USD)"];
        pdf.setFontSize(9);
        pdf.setFont("helvetica", "bold");
        pdf.setFillColor(30, 60, 110);
        pdf.setTextColor(255, 255, 255);
        let cx = 20;
        headers.forEach((h, i) => { pdf.setFillColor(30, 60, 110); pdf.rect(cx, yPos, colWidths[i], 8, 'F'); pdf.text(h, cx + 2, yPos + 5.5); cx += colWidths[i]; });
        yPos += 8;
        pdf.setTextColor(0, 0, 0);
        pdf.setFont("helvetica", "normal");
        soldHectares.forEach((h, idx) => {
          if (yPos > 270) { pdf.addPage(); yPos = 20; }
          pdf.setFillColor(idx % 2 === 0 ? 250 : 255, idx % 2 === 0 ? 250 : 255, idx % 2 === 0 ? 250 : 255);
          cx = 20;
          colWidths.forEach(w => { pdf.rect(cx, yPos, w, 8, 'FD'); cx += w; });
          pdf.text(h.name.substring(0, 22), 22, yPos + 5.5);
          pdf.text((h.buyer_name || "N/A").substring(0, 20), 77, yPos + 5.5);
          pdf.text(formatPrice(Number(h.amount_paid || h.prix)), 127, yPos + 5.5);
          yPos += 8;
        });
      }

      const pageCount = (pdf as any).internal.getNumberOfPages();
      for (let i = 1; i <= pageCount; i++) {
        pdf.setPage(i);
        pdf.setFontSize(8);
        pdf.setFont("helvetica", "italic");
        pdf.setTextColor(100, 100, 100);
        pdf.text(`Rapport mensuel - ${monthLabel}`, 105, 285, { align: "center" });
      }

      pdf.save(`rapport-ventes-${monthKey}.pdf`);
      toast.success(`Rapport de ${monthLabel} téléchargé`);
    } catch (error) {
      console.error("Erreur export mensuel:", error);
      toast.error("Erreur lors de la génération du rapport mensuel");
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">Chargement...</p>
        </div>
      </div>
    );
  }

  const ha = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  const part = (n: number) => `${stats.totalHectaresConcession > 0 ? Math.min(100, (n / stats.totalHectaresConcession) * 100) : 0}%`;

  return (
    <div className="flex min-h-screen flex-col bg-background lg:flex-row">
      <DashboardSidebar />

      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
        <PageHeader
          title={`Bonjour ${profile?.full_name || ""}`.trim()}
          description="L'état de la concession et les dernières opérations."
          actions={
            <>
              <Button variant="outline" onClick={handleExportReport}><Download className="h-4 w-4" />Exporter en PDF</Button>
              <Button onClick={() => setShowUnifiedSaleDialog(true)}><PlusCircle className="h-4 w-4" />Enregistrer une vente</Button>
            </>
          }
        />

        {/* La concession entière, à l'échelle : ce qui est vendu et ce qui reste */}
        <section aria-label="Occupation de la concession" className="mb-5 rounded-xl border border-border bg-card p-5 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
            <div>
              <p className="text-3xl font-semibold tabular-nums tracking-tight sm:text-4xl">
                {ha(stats.totalHectaresEpuises)} ha <span className="text-lg font-normal text-muted-foreground sm:text-xl">vendus au total</span>
              </p>
              <p className="mt-1 text-muted-foreground">
                soit environ {stats.totalQuotasEpuisesParcelles.toLocaleString("fr-FR")} parcelles
              </p>
            </div>
            <p className="text-muted-foreground">sur {ha(stats.totalHectaresConcession)} ha de concession</p>
          </div>
          <div className="mt-5 flex h-4 gap-0.5 overflow-hidden rounded-full bg-muted" role="img"
            aria-label={`${ha(stats.rateEpuisement)} % de la concession est vendu`}>
            <div className="bg-primary" style={{ width: part(stats.directSoldHectares) }} />
            <div className="bg-secondary" style={{ width: part(stats.parcellesSoldInHectares) }} />
          </div>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
            {[
              { couleur: "bg-primary", nom: "Vendu en hectares", valeur: `${ha(stats.directSoldHectares)} ha`, detail: `${stats.directSoldHectaresCount} vente${stats.directSoldHectaresCount > 1 ? "s" : ""}` },
              { couleur: "bg-secondary", nom: "Vendu en parcelles", valeur: `${ha(stats.parcellesSoldInHectares)} ha`, detail: `${stats.soldParcellesCount} parcelles, à raison de 15 par hectare` },
              { couleur: "bg-muted-foreground/30", nom: "Disponible", valeur: `${ha(stats.remainingHectares)} ha`, detail: `soit environ ${stats.remainingParcelles.toLocaleString("fr-FR")} parcelles` },
            ].map((l) => (
              <div key={l.nom} className="flex gap-2.5">
                <span aria-hidden className={`mt-1 h-3 w-3 shrink-0 rounded-sm ${l.couleur}`} />
                <div>
                  <dt className="text-muted-foreground">{l.nom}</dt>
                  <dd><span className="text-base font-semibold tabular-nums text-foreground">{l.valeur}</span><span className="block text-muted-foreground">{l.detail}</span></dd>
                </div>
              </div>
            ))}
          </dl>
        </section>

        <Chiffres className="mb-5" chiffres={[
          ...(canViewRevenue ? [{ titre: "Revenus", valeur: `${Math.round(stats.totalRevenue).toLocaleString("fr-FR")} USD` }] : []),
          { titre: "Ventes enregistrées", valeur: stats.soldParcelles.toLocaleString("fr-FR") },
          { titre: "Prix moyen par parcelle", valeur: `${Math.round(stats.averagePrice).toLocaleString("fr-FR")} USD` },
          { titre: "Part vendue", valeur: `${ha(stats.rateEpuisement)} %` },
        ]} />

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <section className="min-w-0 rounded-xl border border-border bg-card p-5">
            <h2 className="font-semibold text-foreground">Ventes par mois</h2>
            <p className="mb-4 text-sm text-muted-foreground">Cliquez sur un mois pour télécharger son rapport.</p>
            <div className="h-64">
              {monthlyData.length === 0 ? (
                <p className="flex h-full items-center justify-center text-sm text-muted-foreground">Le graphique apparaîtra après la première vente datée.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthlyData} margin={{ left: -16 }} style={{ cursor: "pointer" }} onClick={(data) => {
                    if (data && data.activePayload && data.activePayload[0]) exportMonthlyPDF(data.activePayload[0].payload.sortKey);
                  }}>
                    <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="month" stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} />
                    <YAxis stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
                    <Tooltip
                      cursor={{ fill: "hsl(var(--muted))" }}
                      contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: "8px" }}
                      formatter={(value: number, name: string) => name === "revenus" ? [`${value.toLocaleString("fr-FR")} USD`, "Revenus"] : [value, "Ventes"]}
                    />
                    <Bar dataKey="ventes" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} maxBarSize={56} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </section>

          <section className="min-w-0 rounded-xl border border-border bg-card p-5">
            <h2 className="font-semibold text-foreground">Hectares qui rapportent le plus</h2>
            <p className="mb-4 text-sm text-muted-foreground">Les cinq premiers, par revenus.</p>
            {hectareStats.length === 0 ? (
              <p className="flex h-64 items-center justify-center text-sm text-muted-foreground">Aucune vente sur un hectare pour le moment.</p>
            ) : (
              <ul className="space-y-4">
                {hectareStats.slice(0, 5).map((h) => (
                  <li key={h.id}>
                    <div className="mb-1.5 flex justify-between gap-4 text-sm">
                      <span className="min-w-0 truncate font-medium">{h.name}</span>
                      <span className="shrink-0 tabular-nums">{h.revenue.toLocaleString("fr-FR")} USD</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${(h.revenue / Math.max(1, ...hectareStats.map((x) => x.revenue))) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <div className="mt-5"><RecentActivityFeed /></div>

        {/* Guichet unique d'enregistrement de vente / terrain */}
        <UnifiedLandSaleDialog
          open={showUnifiedSaleDialog}
          onOpenChange={setShowUnifiedSaleDialog}
          onSuccess={() => {
            setShowUnifiedSaleDialog(false);
            loadStats();
          }}
        />
      </main>
    </div>
  );
};

export default Dashboard;
