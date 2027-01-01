import { Chiffres } from "@/components/Chiffres";
import { afficherRmb } from "@/lib/rmbSuite";
import { estGratuit, Gratuit } from "@/components/Tableau";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { 
  User, MapPin, Phone, Mail, Calendar, DollarSign, 
  Briefcase, Heart, Baby, Home, Globe, ChevronRight, 
  ChevronDown, FileText, FolderOpen, Pencil, AlertTriangle, CheckCircle2,
  SlidersHorizontal, Trash2
} from "lucide-react";
import { BuyerDocuments } from "@/components/BuyerDocuments";
import { PaymentHistory } from "@/components/PaymentHistory";
import { estEchelonnee } from "@/lib/versements";

interface Acheteur {
  id: string;
  buyer_name: string;
  buyer_phone: string | null;
  buyer_email: string | null;
  buyer_last_name: string | null;
  buyer_first_name: string | null;
  buyer_profession: string | null;
  buyer_birth_place: string | null;
  buyer_birth_date: string | null;
  buyer_marital_status: string | null;
  buyer_children_count: number | null;
  buyer_address: string | null;
  buyer_village_origin: string | null;
  buyer_groupement: string | null;
  buyer_secteur: string | null;
  buyer_territoire: string | null;
  buyer_province: string | null;
  parcelles: {
    id: string;
    numero: string;
    surface: number;
    prix: number;
    sale_date: string | null;
    hectare_id?: string | null;
    payment_type: string;
    amount_paid: number;
    remaining_amount: number;
    sale_type: string;
    purchase_type: string | null;
    rmb_number: string | null;
    hectares?: {
      name: string;
      location: string;
    } | null;
  }[];
  hectares: {
    id: string;
    name: string;
    surface: number;
    prix: number;
    sale_date: string | null;
    location: string | null;
    payment_type: string;
    amount_paid: number;
    remaining_amount: number;
    sale_type: string;
    purchase_type: string | null;
    rmb_number: string | null;
  }[];
  totalAchat: number;
  nombreParcelles: number;
  nombreHectares: number;
  documents_count?: number;
  has_documents?: boolean;
}

interface BuyerDetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  acheteur: Acheteur | null;
  onEditIdentification?: (acheteur: Acheteur) => void;
  onEditQuota?: (acheteur: Acheteur) => void;
  onDeleteBuyer?: (acheteur: Acheteur) => void;
  onDocumentsUpdated?: () => void;
}

function InfoItem({ icon: Icon, label, value, className = "" }: { 
  icon?: any; 
  label: string; 
  value: string | number | null | undefined;
  className?: string;
}) {
  const displayValue = value !== null && value !== undefined && value !== '' 
    ? value 
    : null;
  
  return (
    <div className={`flex items-start gap-2 ${className}`}>
      {Icon && <Icon className="w-4 h-4 text-primary/60 mt-0.5 shrink-0" />}
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-sm font-medium text-foreground truncate">
          {displayValue || <span className="italic text-muted-foreground font-normal">Non renseigné</span>}
        </p>
      </div>
    </div>
  );
}

interface CollapsibleSectionProps {
  title: string;
  icon: any;
  defaultOpen?: boolean;
  children: React.ReactNode;
  badge?: string;
  onEdit?: () => void;
}

function CollapsibleSection({ title, icon: Icon, defaultOpen = true, children, badge, onEdit }: CollapsibleSectionProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  
  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between bg-muted/50 px-3 sm:px-4 py-2.5 sm:py-3 border-b border-border">
          <CollapsibleTrigger className="flex-1 flex items-center justify-between hover:bg-muted/70 transition-colors -mx-3 sm:-mx-4 -my-2.5 sm:-my-3 px-3 sm:px-4 py-2.5 sm:py-3">
            <h4 className="font-semibold text-foreground flex items-center gap-2 text-sm sm:text-base">
              <Icon className="w-4 h-4 text-primary" />
              {title}
              {badge && <span className="font-normal tabular-nums text-muted-foreground">{badge}</span>}
            </h4>
            <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
          </CollapsibleTrigger>
          {onEdit && (
            <Button
              variant="ghost"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                onEdit();
              }}
              className="ml-2 h-7 px-2 shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" />
            </Button>
          )}
        </div>
        <CollapsibleContent>
          <div className="p-3 sm:p-4">
            {children}
          </div>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}

export function BuyerDetailsDialog({
  open,
  onOpenChange,
  acheteur,
  onEditIdentification,
  onEditQuota,
  onDeleteBuyer,
  onDocumentsUpdated,
}: BuyerDetailsDialogProps) {
  if (!acheteur) return null;

  const [liveDocsCount, setLiveDocsCount] = useState<number>(
    acheteur.documents_count ?? (acheteur.has_documents ? 1 : 0)
  );

  useEffect(() => {
    setLiveDocsCount(acheteur.documents_count ?? (acheteur.has_documents ? 1 : 0));
  }, [acheteur.id, acheteur.documents_count, acheteur.has_documents]);

  const hasDocs = liveDocsCount > 0;
  const echelonnes = [
    ...acheteur.hectares.map((h) => ({ ...h, nom: h.name, type: "hectare" as const })),
    ...acheteur.parcelles.map((p) => ({ ...p, nom: p.numero, type: "parcelle" as const })),
  ].filter(estEchelonnee);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] max-w-4xl h-[90vh] flex flex-col bg-card p-0 sm:w-full">
        {/* Header fixe */}
        <div className="shrink-0 border-b border-border">
          <DialogHeader className="p-4 pr-12 text-left">
            <div className="flex items-center justify-between gap-3 sm:gap-4 flex-wrap">
              <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                <div className="min-w-0 flex-1">
                  <DialogTitle className="text-lg sm:text-xl font-bold text-foreground truncate">
                    {acheteur.buyer_name}
                  </DialogTitle>
                  <p className="text-sm text-muted-foreground">{acheteur.buyer_phone || "Téléphone non renseigné"}</p>
                </div>
              </div>

              {/* Actions Header */}
              <div className="flex items-center gap-2">
                {onEditQuota && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onEditQuota(acheteur)}
                    className="h-8 text-xs font-semibold gap-1.5 border-primary/30 hover:bg-primary/10 text-primary shadow-2xs"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>Modifier le quota</span>
                  </Button>
                )}
                {onDeleteBuyer && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onDeleteBuyer(acheteur)}
                    className="h-8 text-xs text-muted-foreground hover:text-destructive hover:bg-destructive/10 gap-1.5"
                    title="Supprimer ce concessionnaire"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Supprimer</span>
                  </Button>
                )}
              </div>
            </div>
          </DialogHeader>
        </div>

        {/* Contenu scrollable */}
        <ScrollArea className="flex-1 px-3 sm:px-4">
          <div className="py-4 space-y-3 sm:space-y-4">
            {/* Stats Summary - toujours visible */}
            <Chiffres className="lg:grid-cols-2" chiffres={[
              {
                titre: "Terrains",
                valeur: [
                  acheteur.nombreParcelles > 0 ? `${acheteur.nombreParcelles} parcelle${acheteur.nombreParcelles > 1 ? "s" : ""}` : null,
                  acheteur.nombreHectares > 0 ? `${acheteur.nombreHectares.toLocaleString("fr-FR")} ha` : null,
                ].filter(Boolean).join(" et ") || "Aucun",
              },
              { titre: "Payé", valeur: `${acheteur.totalAchat.toLocaleString("fr-FR")} USD` },
            ]} />

            {/* Section Identification - collapsible */}
            <CollapsibleSection 
              title="Fiche d'identification" 
              icon={User} 
              defaultOpen={false}
              onEdit={onEditIdentification ? () => onEditIdentification(acheteur) : undefined}
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Identité */}
                <div className="space-y-2 p-2.5 bg-muted/30 rounded-lg">
                  <p className="text-xs sm:text-xs font-semibold text-muted-foreground">Identité</p>
                  <InfoItem label="Nom complet" value={acheteur.buyer_name} />
                  <InfoItem icon={Briefcase} label="Profession" value={acheteur.buyer_profession} />
                </div>

                {/* Naissance */}
                <div className="space-y-2 p-2.5 bg-muted/30 rounded-lg">
                  <p className="text-xs sm:text-xs font-semibold text-muted-foreground">Naissance</p>
                  <InfoItem icon={MapPin} label="Lieu" value={acheteur.buyer_birth_place} />
                  <InfoItem 
                    icon={Calendar}
                    label="Date" 
                    value={acheteur.buyer_birth_date 
                      ? new Date(acheteur.buyer_birth_date).toLocaleDateString('fr-FR') 
                      : null
                    } 
                  />
                </div>

                {/* État civil */}
                <div className="space-y-2 p-2.5 bg-muted/30 rounded-lg">
                  <p className="text-xs sm:text-xs font-semibold text-muted-foreground">État civil</p>
                  <InfoItem icon={Heart} label="Situation" value={acheteur.buyer_marital_status} />
                  <InfoItem icon={Baby} label="Enfants" value={acheteur.buyer_children_count} />
                </div>

                {/* Contact */}
                <div className="space-y-2 p-2.5 bg-muted/30 rounded-lg">
                  <p className="text-xs sm:text-xs font-semibold text-muted-foreground">Contact</p>
                  <InfoItem icon={Home} label="Adresse" value={acheteur.buyer_address} />
                  <InfoItem icon={Phone} label="Téléphone" value={acheteur.buyer_phone} />
                  <InfoItem icon={Mail} label="Email" value={acheteur.buyer_email} />
                </div>

                {/* Origine */}
                <div className="space-y-2 p-2.5 bg-muted/30 rounded-lg sm:col-span-2">
                  <p className="text-xs sm:text-xs font-semibold text-muted-foreground flex items-center gap-1">
                    <Globe className="w-3 h-3" />
                    Origine
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    <InfoItem label="Village" value={acheteur.buyer_village_origin} />
                    <InfoItem label="Groupement" value={acheteur.buyer_groupement} />
                    <InfoItem label="Secteur" value={acheteur.buyer_secteur} />
                    <InfoItem label="Territoire" value={acheteur.buyer_territoire} />
                    <InfoItem label="Province" value={acheteur.buyer_province} />
                  </div>
                </div>
              </div>
            </CollapsibleSection>

            {/* Section Achats - collapsible */}
            <CollapsibleSection 
              title="Achats effectués" 
              icon={MapPin} 
              defaultOpen={true}
              badge={`${acheteur.nombreParcelles + acheteur.nombreHectares}`}
              onEdit={onEditQuota ? () => onEditQuota(acheteur) : undefined}
            >
              {acheteur.parcelles.length + acheteur.hectares.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">Aucun achat enregistré</p>
              ) : (
                <ul className="divide-y divide-border">
                  {[
                    ...acheteur.hectares.map((h) => ({ ...h, nom: h.name, taille: `${Number(h.surface).toLocaleString("fr-FR")} ha`, lieu: "" })),
                    ...acheteur.parcelles.map((p) => ({ ...p, nom: p.numero, taille: `${Number(p.surface || 600).toLocaleString("fr-FR")} m²`, lieu: p.hectares?.name || "Parcelle seule" })),
                  ].map((t) => {
                    const rmb = afficherRmb(t.rmb_number);
                    const gratuit = estGratuit(t);
                    const aRenseigner = t.sale_type === "a_renseigner" || !t.sale_type;
                    const reste = gratuit ? 0 : Number(t.remaining_amount || 0);
                    return (
                      <li key={t.id} className={`-mx-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-1 px-3 py-3 text-sm ${gratuit ? "bg-violet-100/70 dark:bg-violet-500/15" : ""}`}>
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground">{t.nom}</p>
                          <p className="text-muted-foreground">
                            {[rmb && rmb !== t.nom ? rmb : null, t.taille, t.lieu, t.sale_date ? `vendu le ${new Date(t.sale_date).toLocaleDateString("fr-FR")}` : null].filter(Boolean).join(", ")}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-medium tabular-nums">
                            {gratuit ? <Gratuit /> : aRenseigner && !Number(t.prix) ? <span className="text-amber-700 dark:text-amber-400">Prix à renseigner</span> : `${Number(t.prix || 0).toLocaleString("fr-FR")} USD`}
                          </p>
                          {reste > 0 && <p className="font-medium tabular-nums text-destructive">Reste {reste.toLocaleString("fr-FR")} USD</p>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CollapsibleSection>

            {echelonnes.map((t) => (
              <PaymentHistory key={t.id} titre={`Versements pour ${t.nom}`}
                {...(t.type === "hectare" ? { hectareIds: [t.id] } : { parcelleIds: [t.id] })}
                vente={{ type: t.type, id: t.id, prix: Number(t.prix || 0), paye: Number(t.amount_paid || 0), reste: Number(t.remaining_amount || 0) }} />
            ))}
            <PaymentHistory masquerSiVide={echelonnes.length > 0} titre={echelonnes.length > 0 ? "Autres versements" : undefined}
              parcelleIds={acheteur.parcelles.filter((p) => !estEchelonnee(p)).map((p) => p.id)}
              hectareIds={acheteur.hectares.filter((h) => !estEchelonnee(h)).map((h) => h.id)} />

            {/* Section Documents - collapsible */}
            <CollapsibleSection 
              title="Documents" 
              icon={FolderOpen} 
              defaultOpen={true}
              badge={String(liveDocsCount)}
            >
              {!hasDocs ? (
                <p className="mb-4 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                  Dossier incomplet : ajoutez ci-dessous le contrat, l'acte ou la pièce d'identité.
                </p>
              ) : null}
              <BuyerDocuments 
                buyerId={acheteur.id}
                buyerName={acheteur.buyer_name}
                onDocumentsCountChange={(count) => setLiveDocsCount(count)}
                onDocumentsUpdated={onDocumentsUpdated}
              />
            </CollapsibleSection>
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
