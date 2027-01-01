import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { modeDe, typePaiement, type Mode } from "@/lib/typeVente";
import { dateDuVersement } from "@/lib/versements";
import { cn } from "@/lib/utils";

/** Un mode, une couleur : la même dans les tableaux, les cartes et les formulaires. */
export const MODES: Record<Mode, { nom: string; aide: string; point: string; fond: string; bord: string; trait: string }> = {
  normal: {
    nom: "Vente normale", aide: "L'acheteur paie un prix convenu.",
    point: "bg-blue-600", fond: "bg-blue-500/10 text-blue-800 dark:text-blue-300", bord: "border-blue-600/40",
    trait: "shadow-[inset_4px_0_0_#2563eb]",
  },
  onereux: {
    nom: "À titre onéreux", aide: "Attribué contre une contrepartie. Le prix est facultatif.",
    point: "bg-violet-600", fond: "bg-violet-500/15 text-violet-800 dark:text-violet-300", bord: "border-violet-600/50",
    trait: "shadow-[inset_4px_0_0_#7c3aed]",
  },
  a_renseigner: {
    nom: "À renseigner", aide: "Le prix et la date seront complétés plus tard.",
    point: "bg-amber-500", fond: "bg-amber-500/15 text-amber-800 dark:text-amber-300", bord: "border-amber-500/60",
    trait: "shadow-[inset_4px_0_0_#f59e0b]",
  },
};
const LISTE = Object.keys(MODES) as Mode[];

const Point = ({ mode }: { mode: Mode }) => <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", MODES[mode].point)} />;

export const PastilleMode = ({ mode, children }: { mode: Mode; children?: React.ReactNode }) => (
  <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium", MODES[mode].fond)}>
    <Point mode={mode} />{children ?? MODES[mode].nom}
  </span>
);

/** Liste déroulante des formulaires serrés ; le champ prend la couleur du mode choisi. */
export const ListeModes = ({ value, onChange, className }: { value: string; onChange: (m: Mode) => void; className?: string }) => {
  const mode = modeDe({ sale_type: value });
  return (
    <Select value={mode} onValueChange={(m) => onChange(m as Mode)}>
      <SelectTrigger aria-label="Mode d'acquisition" className={cn("mt-1 font-medium", MODES[mode].fond, MODES[mode].bord, className)}>
        <span className="flex min-w-0 items-center gap-2"><Point mode={mode} /><span className="truncate">{MODES[mode].nom}</span></span>
      </SelectTrigger>
      <SelectContent>
        {LISTE.map((m) => (
          <SelectItem key={m} value={m}><span className="flex items-center gap-2"><Point mode={m} />{MODES[m].nom}</span></SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

/** Les trois modes côte à côte, avec leur explication. */
export const ChoixMode = ({ value, onChange }: { value: string; onChange: (m: Mode) => void }) => (
  <fieldset>
    <legend className="sr-only">Mode d'acquisition</legend>
    <div className="grid gap-2 sm:grid-cols-3">
      {LISTE.map((m) => (
        <label key={m} className={cn("cursor-pointer rounded-lg border p-3 transition-colors focus-within:ring-2 focus-within:ring-ring",
          value === m ? cn(MODES[m].fond, MODES[m].bord) : "border-border hover:bg-muted/50")}>
          <input type="radio" name="mode-acquisition" value={m} checked={value === m} onChange={() => onChange(m)} className="sr-only" />
          <span className="flex items-center gap-2 text-sm font-semibold"><Point mode={m} />{MODES[m].nom}</span>
          <span className={cn("mt-1 block text-xs", value !== m && "text-muted-foreground")}>{MODES[m].aide}</span>
        </label>
      ))}
    </div>
  </fieldset>
);

export interface TerrainVendu {
  id: string;
  sale_type?: string | null;
  payment_type?: string | null;
  prix?: number | null;
  amount_paid?: number | null;
  remaining_amount?: number | null;
  sale_date?: string | null;
}
interface Cible {
  type: "parcelle" | "hectare";
  terrain: TerrainVendu;
  nom: string;
  onFait: () => unknown;
}

const usd = (n: number) => `${n.toLocaleString("fr-FR")} USD`;
const jourLocal = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
};

function FormulaireMode({ type, terrain, onFait, fermer }: Cible & { fermer: () => void }) {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<Mode>(modeDe(terrain));
  const [prix, setPrix] = useState(Number(terrain.prix) > 0 ? String(terrain.prix) : "");
  const [partiel, setPartiel] = useState(Number(terrain.remaining_amount) > 0);
  const [paye, setPaye] = useState(Number(terrain.amount_paid) > 0 ? String(terrain.amount_paid) : "");
  const [date, setDate] = useState(jourLocal(terrain.sale_date));
  const [envoi, setEnvoi] = useState(false);

  const montantPrix = mode === "a_renseigner" ? 0 : Math.max(0, parseFloat(prix) || 0);
  const montantPaye = partiel ? Math.max(0, parseFloat(paye) || 0) : montantPrix;
  const perdu = mode === "a_renseigner" && Number(terrain.prix) > 0;

  const enregistrer = async (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (mode === "normal" && montantPrix <= 0) return toast.error("Indiquez le prix de la vente.");
    if (montantPaye > montantPrix) return toast.error("Le montant déjà payé dépasse le prix.");
    setEnvoi(true);
    const { data, error } = await supabase.from(type === "hectare" ? "hectares" : "parcelles").update({
      sale_type: mode === "a_renseigner" ? null : mode,
      prix: montantPrix,
      payment_type: typePaiement(mode, montantPrix, partiel && montantPaye < montantPrix ? "partiel" : "total"),
      amount_paid: montantPaye,
      remaining_amount: montantPrix - montantPaye,
      // Une date inchangée garde son heure d'origine.
      sale_date: mode === "a_renseigner" || !date ? null : date === jourLocal(terrain.sale_date) ? terrain.sale_date : dateDuVersement(date),
    }).eq("id", terrain.id).select("id");
    setEnvoi(false);
    if (error || !data?.length) {
      console.error("Mode d'acquisition :", error);
      return toast.error(error ? "Le mode n'a pas été enregistré. Vérifiez la connexion et réessayez." : "Votre compte n'a pas le droit de modifier ce terrain.");
    }
    toast.success(`Enregistré : ${MODES[mode].nom.toLowerCase()}`);
    for (const cle of ["acheteurs", "parcelles", "hectares", "existing-buyers-detection"]) void queryClient.invalidateQueries({ queryKey: [cle] });
    fermer();
    await onFait();
  };

  return (
    <form onSubmit={enregistrer} className="space-y-4">
      <ChoixMode value={mode} onChange={setMode} />
      {mode !== "a_renseigner" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <Label htmlFor="mode-prix">{mode === "onereux" ? "Prix ou valeur (USD), facultatif" : "Prix (USD)"}</Label>
            <Input id="mode-prix" type="number" min="0" step="0.01" inputMode="decimal" value={prix} onChange={(e) => setPrix(e.target.value)} className="mt-1" />
          </div>
          <div>
            <Label htmlFor="mode-date">Date, facultative</Label>
            <Input id="mode-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="mt-1" />
          </div>
          {montantPrix > 0 && (
            <>
              <div>
                <Label htmlFor="mode-paiement">Paiement</Label>
                <select id="mode-paiement" value={partiel ? "partiel" : "total"} onChange={(e) => setPartiel(e.target.value === "partiel")}
                  className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                  <option value="total">Tout est payé</option>
                  <option value="partiel">Payé en partie</option>
                </select>
              </div>
              {partiel && (
                <div>
                  <Label htmlFor="mode-paye">Déjà payé (USD)</Label>
                  <Input id="mode-paye" type="number" min="0" step="0.01" inputMode="decimal" value={paye} onChange={(e) => setPaye(e.target.value)} className="mt-1" />
                  <p className="mt-1 text-xs text-muted-foreground">Reste {usd(Math.max(0, montantPrix - montantPaye))}</p>
                </div>
              )}
            </>
          )}
        </div>
      ) : perdu && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
          Le prix de {usd(Number(terrain.prix))}, le montant payé et la date seront effacés de ce terrain.
        </p>
      )}
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button type="button" variant="outline" onClick={fermer} disabled={envoi}>Annuler</Button>
        <Button type="submit" disabled={envoi}>{envoi && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Enregistrer</Button>
      </div>
    </form>
  );
}

/** La pastille du mode ; un clic permet de le changer. */
export function ModeModifiable(cible: Cible) {
  const [ouvert, setOuvert] = useState(false);
  const mode = modeDe(cible.terrain);
  return (
    // La fenêtre est rattachée à cette pastille : ses clics ne doivent pas ouvrir la ligne du tableau.
    <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <button type="button" onClick={() => setOuvert(true)} title="Changer le mode d'acquisition"
        aria-label={`${cible.nom} : ${MODES[mode].nom}. Changer le mode d'acquisition`}
        className="group/mode rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <PastilleMode mode={mode}>{MODES[mode].nom}<Pencil aria-hidden className="h-3 w-3 opacity-50 group-hover/mode:opacity-100" /></PastilleMode>
      </button>
      {ouvert && (
        <Dialog open onOpenChange={setOuvert}>
          <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Mode d'acquisition</DialogTitle>
              <DialogDescription>{cible.nom}</DialogDescription>
            </DialogHeader>
            <FormulaireMode {...cible} fermer={() => setOuvert(false)} />
          </DialogContent>
        </Dialog>
      )}
    </span>
  );
}
