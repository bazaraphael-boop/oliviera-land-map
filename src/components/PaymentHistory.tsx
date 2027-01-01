import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Download, Loader2, Paperclip } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dateDuVersement } from "@/lib/versements";
import { PAYMENT_PROOF_BUCKET, paymentProofPath, paymentProofUpdate, validatePaymentProof } from "@/lib/payment-proof";
import { PaymentProofPicker } from "@/components/PaymentProofPicker";
import { toast } from "sonner";

interface PaymentRecord {
  id: string;
  amount: number;
  payment_date: string;
  invoice_number: string | null;
  proof_file_path?: string | null;
  proof_file_name?: string | null;
}

/** Une vente payée en plusieurs fois : ses montants servent à repérer les versements encore sans date. */
export interface VenteEchelonnee {
  type: "parcelle" | "hectare";
  id: string;
  prix: number;
  paye: number;
  reste: number;
  onAjouter?: () => void;
}

interface Props {
  parcelleIds?: string[];
  hectareIds?: string[];
  titre?: string;
  vente?: VenteEchelonnee;
  /** N'affiche rien quand il n'y a aucun versement. */
  masquerSiVide?: boolean;
}

const usd = (n: number) => `${Number(n || 0).toLocaleString("fr-FR")} USD`;
const jour = (d: string) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

export function PaymentHistory({ parcelleIds = [], hectareIds = [], titre, vente, masquerSiVide = false }: Props) {
  const [downloading, setDownloading] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const queryClient = useQueryClient();
  const { data: canEdit = false } = useQuery({
    queryKey: ["payment-proof-edit-access"],
    queryFn: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return false;
      const { data, error } = await supabase.rpc("is_admin", { _user_id: session.user.id });
      return !error && data === true;
    },
  });
  const { data: payments = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["payment-history", parcelleIds, hectareIds],
    queryFn: async () => {
      const records: PaymentRecord[] = [];
      for (const [column, ids] of [["parcelle_id", parcelleIds], ["hectare_id", hectareIds]] as const) {
        if (!ids.length) continue;
        const { data, error } = await supabase.from("payments").select("*").in(column, ids);
        if (error) throw error;
        records.push(...(data || []));
      }
      return records.sort((a, b) => b.payment_date.localeCompare(a.payment_date));
    },
  });

  const attachProof = async (payment: PaymentRecord) => {
    if (!proofFile || saving || payment.proof_file_path) return;
    const validationError = validatePaymentProof(proofFile);
    if (validationError) { toast.error(validationError); return; }
    setSaving(true);
    let uploadedPath: string | null = null;
    let linked = false;
    try {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !session) throw new Error("Session expirée, veuillez vous reconnecter");
      const path = paymentProofPath(session.user.id, payment.id, proofFile.type);
      const { error: uploadError } = await supabase.storage.from(PAYMENT_PROOF_BUCKET).upload(path, proofFile, { contentType: proofFile.type });
      if (uploadError) throw new Error(`Preuve non enregistrée : ${uploadError.message}`);
      uploadedPath = path;
      const { data, error } = await supabase.from("payments")
        .update(paymentProofUpdate(path, proofFile.name))
        .eq("id", payment.id).is("proof_file_path", null).select("id");
      if (error) throw new Error(`Preuve non rattachée : ${error.message}`);
      if (!data?.length) throw new Error("Ce paiement possède déjà une preuve ou vous n'avez pas le droit de le modifier.");
      linked = true;
      setEditingId(null);
      setProofFile(null);
      await queryClient.invalidateQueries({ queryKey: ["payment-history"] });
      toast.success("Preuve ajoutée au paiement existant");
    } catch (error) {
      if (uploadedPath && !linked) await supabase.storage.from(PAYMENT_PROOF_BUCKET).remove([uploadedPath]);
      toast.error(error instanceof Error ? error.message : "Impossible d'ajouter la preuve");
    } finally { setSaving(false); }
  };

  const download = async (payment: PaymentRecord) => {
    if (!payment.proof_file_path) return;
    setDownloading(payment.id);
    try {
      const { data, error } = await supabase.storage.from(PAYMENT_PROOF_BUCKET).download(payment.proof_file_path);
      if (error || !data) throw error || new Error("Preuve introuvable");
      const url = URL.createObjectURL(data);
      const link = document.createElement("a");
      link.href = url;
      link.download = payment.proof_file_name || "preuve-paiement";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error("Impossible de télécharger la preuve de paiement");
    } finally { setDownloading(null); }
  };

  const date = payments.reduce((total, p) => total + Number(p.amount || 0), 0);
  const sansDate = vente && !isLoading && !isError ? Math.max(0, Math.round((vente.paye - date) * 100) / 100) : 0;
  if (masquerSiVide && !isLoading && !isError && payments.length === 0) return null;

  return (
    <section className="space-y-3" aria-label={titre ?? "Versements"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">{titre ?? "Versements"}</h4>
        {vente?.onAjouter && vente.reste > 0 && <Button type="button" size="sm" onClick={vente.onAjouter}>Ajouter un versement</Button>}
      </div>
      {vente && (
        <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-border bg-border text-sm">
          {([["Prix", vente.prix, ""], ["Déjà payé", vente.paye, ""], ["Reste à payer", vente.reste, vente.reste > 0 ? "text-destructive" : ""]] as const).map(([nom, n, couleur]) => (
            <div key={nom} className="bg-card px-3 py-2.5">
              <dt className="text-muted-foreground">{nom}</dt>
              <dd className={`font-semibold tabular-nums ${couleur}`}>{usd(n)}</dd>
            </div>
          ))}
        </dl>
      )}
      {isLoading ? (
        <p className="text-sm text-muted-foreground">Chargement…</p>
      ) : isError ? (
        <div className="flex items-center gap-2">
          <p className="text-sm text-destructive">Les versements n'ont pas pu être chargés.</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>Réessayer</Button>
        </div>
      ) : payments.length === 0 && sansDate === 0 ? (
        <p className="text-sm text-muted-foreground">Aucun versement enregistré</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border text-sm">
          {payments.map((payment) => (
            <li key={payment.id} className="px-3 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
                <span className="flex-1 whitespace-nowrap">{jour(payment.payment_date)}</span>
                <strong className="font-semibold tabular-nums">{usd(payment.amount)}</strong>
                {payment.proof_file_path ? (
                  <Button type="button" variant="outline" size="sm" className="w-full sm:w-52" disabled={downloading === payment.id} onClick={() => download(payment)} title={payment.proof_file_name ?? undefined}>
                    {downloading === payment.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}Télécharger la preuve
                  </Button>
                ) : canEdit ? (
                  <Button type="button" variant="ghost" size="sm" className="w-full text-muted-foreground sm:w-52" disabled={saving} onClick={() => { setEditingId(payment.id); setProofFile(null); }}>
                    <Paperclip className="h-4 w-4" />Ajouter une preuve
                  </Button>
                ) : null}
              </div>
              {editingId === payment.id && !payment.proof_file_path && (
                <div className="mt-3 space-y-3 border-t border-border pt-3">
                  <PaymentProofPicker file={proofFile} onChange={setProofFile} disabled={saving} />
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button type="button" variant="outline" size="sm" disabled={saving} onClick={() => { setEditingId(null); setProofFile(null); }}>Annuler</Button>
                    <Button type="button" size="sm" disabled={!proofFile || saving} onClick={() => attachProof(payment)}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}Enregistrer la preuve</Button>
                  </div>
                </div>
              )}
            </li>
          ))}
          {vente && sansDate > 0 && <VersementSansDate vente={vente} montant={sansDate} />}
        </ul>
      )}
    </section>
  );
}

/**
 * Argent déjà compté dans le total payé, mais dont la date n'a jamais été enregistrée (acompte de l'inscription).
 * On ajoute seulement la ligne datée : les montants de la vente ne changent pas.
 */
const VersementSansDate = ({ vente, montant }: { vente: VenteEchelonnee; montant: number }) => {
  const queryClient = useQueryClient();
  const [ouvert, setOuvert] = useState(false);
  const [somme, setSomme] = useState("");
  const [jourVerse, setJourVerse] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const aujourdhui = new Date().toLocaleDateString("fr-CA");

  const enregistrer = async () => {
    const valeur = Number(somme.replace(/\s/g, "").replace(",", "."));
    if (!(valeur > 0) || valeur > montant) { toast.error(`Le montant doit être compris entre 1 et ${usd(montant)}.`); return; }
    if (!jourVerse || jourVerse > aujourdhui) { toast.error("Choisissez la date du versement, au plus tard aujourd'hui."); return; }
    setEnvoi(true);
    const { error } = await supabase.from("payments").insert([{
      amount: valeur,
      payment_date: dateDuVersement(jourVerse),
      notes: "Date ajoutée après coup",
      ...(vente.type === "hectare" ? { hectare_id: vente.id } : { parcelle_id: vente.id }),
    }]);
    setEnvoi(false);
    if (error) { toast.error(`La date n'a pas été enregistrée : ${error.message}`); return; }
    toast.success("Date du versement enregistrée");
    setOuvert(false);
    await queryClient.invalidateQueries({ queryKey: ["payment-history"] });
  };

  return (
    <li className="px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <span className="flex-1 whitespace-nowrap text-amber-700 dark:text-amber-400">Date non enregistrée</span>
        <strong className="font-semibold tabular-nums">{usd(montant)}</strong>
        {!ouvert && <Button type="button" variant="outline" size="sm" className="w-full sm:w-52" onClick={() => { setSomme(String(montant)); setJourVerse(""); setOuvert(true); }}>Indiquer la date</Button>}
      </div>
      {ouvert && (
        <div className="mt-3 space-y-3 border-t border-border pt-3">
          <p className="text-muted-foreground">S'il y a eu plusieurs versements, enregistrez-les un par un avec leur montant.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1"><span>Montant (USD)</span><Input inputMode="decimal" value={somme} onChange={(e) => setSomme(e.target.value)} disabled={envoi} /></label>
            <label className="space-y-1"><span>Date du versement</span><Input type="date" max={aujourdhui} value={jourVerse} onChange={(e) => setJourVerse(e.target.value)} disabled={envoi} /></label>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" disabled={envoi} onClick={() => setOuvert(false)}>Annuler</Button>
            <Button type="button" size="sm" disabled={envoi} onClick={() => void enregistrer()}>{envoi && <Loader2 className="h-4 w-4 animate-spin" />}Enregistrer</Button>
          </div>
        </div>
      )}
    </li>
  );
};
