import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { getCurrentUser } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { Principal, Tableau } from "@/components/Tableau";
import { Input } from "@/components/ui/input";
import { Search, Upload, Download, Trash2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import DashboardSidebar from "@/components/DashboardSidebar";
import PageHeader from "@/components/PageHeader";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";

interface Document {
  id: string;
  type: string;
  title: string;
  file_url: string | null;
  created_at: string;
  uploaded_by: string | null;
  parcelle_id: string | null;
}

interface BuyerDocument {
  id: string;
  document_type: string;
  file_name: string;
  file_path: string;
  uploaded_at: string;
  buyer_id: string;
  notes: string | null;
}

interface UnifiedDocument {
  id: string;
  type: string;
  title: string;
  created_at: string;
  source: 'parcelle' | 'acheteur';
  file_url?: string | null;
  file_path?: string | null;
  buyer_id?: string;
  parcelle_id?: string | null;
  notes?: string | null;
}

interface Parcelle {
  id: string;
  numero: string;
}

const Documents = () => {
  const navigate = useNavigate();
  const [documents, setDocuments] = useState<UnifiedDocument[]>([]);
  const [parcelles, setParcelles] = useState<Parcelle[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [newDocument, setNewDocument] = useState({
    type: "",
    title: "",
    parcelle_id: "",
  });

  useEffect(() => {
    checkAuth();
    loadAllDocuments();
    loadParcelles();

    // Configuration Realtime pour buyer_documents
    const buyerDocsChannel = supabase
      .channel('buyer-documents-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'buyer_documents'
        },
        () => {
          loadAllDocuments();
        }
      )
      .subscribe();

    // Configuration Realtime pour documents
    const docsChannel = supabase
      .channel('documents-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'documents'
        },
        () => {
          loadAllDocuments();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(buyerDocsChannel);
      supabase.removeChannel(docsChannel);
    };
  }, []);

  const checkAuth = async () => {
    const { data: { user } } = await getCurrentUser();
    if (!user) {
      navigate("/login");
    }
  };

  const loadAllDocuments = async () => {
    try {
      // Charger les documents parcelles
      const { data: parcelDocs, error: parcelError } = await supabase
        .from("documents")
        .select("*")
        .order("created_at", { ascending: false });

      if (parcelError) throw parcelError;

      // Charger les documents acheteurs
      const { data: buyerDocs, error: buyerError } = await supabase
        .from("buyer_documents")
        .select("*")
        .order("uploaded_at", { ascending: false });

      if (buyerError) throw buyerError;

      // Mapper les documents parcelles
      const mappedParcelDocs: UnifiedDocument[] = (parcelDocs || []).map(doc => ({
        id: doc.id,
        type: doc.type,
        title: doc.title,
        created_at: doc.created_at,
        source: 'parcelle' as const,
        file_url: doc.file_url,
        parcelle_id: doc.parcelle_id,
      }));

      // Mapper les documents acheteurs
      const mappedBuyerDocs: UnifiedDocument[] = (buyerDocs || []).map(doc => ({
        id: doc.id,
        type: doc.document_type,
        title: doc.file_name,
        created_at: doc.uploaded_at,
        source: 'acheteur' as const,
        buyer_id: doc.buyer_id,
        file_path: doc.file_path,
        notes: doc.notes,
      }));

      // Fusionner et trier par date
      const allDocs = [...mappedParcelDocs, ...mappedBuyerDocs].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );

      setDocuments(allDocs);
    } catch (error) {
      console.error("Erreur:", error);
      toast.error("Erreur lors du chargement des documents");
    } finally {
      setLoading(false);
    }
  };

  const loadParcelles = async () => {
    try {
      const { data, error } = await supabase
        .from("parcelles")
        .select("id, numero")
        .order("numero");

      if (error) throw error;
      setParcelles(data || []);
    } catch (error) {
      console.error("Erreur:", error);
    }
  };

  const handleDownloadUnified = async (doc: UnifiedDocument) => {
    try {
      setDownloadingId(doc.id);
      toast.info("Téléchargement en cours...");

      const filePath = doc.file_path || doc.file_url;
      if (!filePath) {
        toast.error("Aucun fichier associé à ce document");
        return;
      }

      // Si c'est une URL externe complète HTTP(S)
      if (filePath.startsWith("http://") || filePath.startsWith("https://")) {
        const response = await fetch(filePath);
        const blob = await response.blob();
        const blobUrl = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = doc.title || "document";
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(blobUrl);
        document.body.removeChild(a);
        toast.success("Document téléchargé");
        return;
      }

      // C'est un chemin de stockage Supabase dans "buyer-documents"
      const { data, error } = await supabase.storage
        .from("buyer-documents")
        .download(filePath);

      if (error || !data) {
        // Fallback: URL signée
        const { data: signedData, error: signedError } = await supabase.storage
          .from("buyer-documents")
          .createSignedUrl(filePath, 3600, {
            download: doc.title || "document",
          });

        if (signedError || !signedData?.signedUrl) {
          throw signedError || new Error("Impossible de télécharger le fichier");
        }

        const link = document.createElement("a");
        link.href = signedData.signedUrl;
        link.download = doc.title || "document";
        link.target = "_blank";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      } else {
        const blobUrl = window.URL.createObjectURL(data);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = doc.title || "document";
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(blobUrl);
        document.body.removeChild(a);
      }
      toast.success("Document téléchargé avec succès");
    } catch (err: any) {
      console.error("Erreur téléchargement:", err);
      toast.error("Erreur lors du téléchargement : " + (err?.message || "inconnue"));
    } finally {
      setDownloadingId(null);
    }
  };

  const handleAddDocument = async () => {
    if (!newDocument.type || !newDocument.title) {
      toast.error("Veuillez remplir tous les champs requis");
      return;
    }

    try {
      const { data: { user } } = await getCurrentUser();
      
      const { error } = await supabase.from("documents").insert({
        type: newDocument.type,
        title: newDocument.title,
        parcelle_id: newDocument.parcelle_id || null,
        uploaded_by: user?.id,
      });

      if (error) throw error;

      toast.success("Document ajouté avec succès");
      setShowAddDialog(false);
      setNewDocument({ type: "", title: "", parcelle_id: "" });
      loadAllDocuments();
    } catch (error) {
      console.error("Erreur:", error);
      toast.error("Erreur lors de l'ajout du document");
    }
  };

  const handleDeleteDocument = async (doc: UnifiedDocument) => {
    if (!confirm(`Êtes-vous sûr de vouloir supprimer "${doc.title}" ?`)) {
      return;
    }

    try {
      if (doc.source === 'acheteur') {
        if (doc.file_path) {
          await supabase.storage.from("buyer-documents").remove([doc.file_path]);
        }
        const { error } = await supabase
          .from("buyer_documents")
          .delete()
          .eq("id", doc.id);
        if (error) throw error;
      } else {
        if (doc.file_url && !doc.file_url.startsWith("http")) {
          await supabase.storage.from("buyer-documents").remove([doc.file_url]);
        }
        const { error } = await supabase
          .from("documents")
          .delete()
          .eq("id", doc.id);
        if (error) throw error;
      }

      toast.success("Document supprimé avec succès");
      loadAllDocuments();
    } catch (error) {
      console.error("Erreur:", error);
      toast.error("Erreur lors de la suppression du document");
    }
  };

  const filteredDocuments = documents.filter((doc) =>
    doc.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    doc.type.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background lg:flex-row">
      <DashboardSidebar />

      <div className="flex-1 p-4 sm:p-6 lg:p-8 min-w-0">
        <PageHeader
          title="Documents"
          description="Archivez les pièces liées aux ventes : contrats, reçus, pièces d'identité."
        />

        <div className="flex items-center gap-4 mb-6">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Rechercher un document..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
            />
          </div>

          <Button onClick={() => setShowAddDialog(true)}>
            <Upload className="w-4 h-4 mr-2" />
            Nouveau Document
          </Button>
        </div>

        <Tableau
          nom="Documents"
          lignes={filteredDocuments}
          cle={(d) => `${d.source}-${d.id}`}
          unite={["document", "documents"]}
          filtre={searchTerm}
          vide={searchTerm ? "Aucun document ne correspond à votre recherche." : "Aucun document pour le moment. Ajoutez le premier avec « Nouveau Document »."}
          colonnes={[
            { titre: "Document", tri: (d) => d.title, rendu: (d) => <Principal detail={d.notes}>{d.title}</Principal> },
            { titre: "Type", tri: (d) => d.type, rendu: (d) => d.type },
            { titre: "Concerne", tri: (d) => d.source, rendu: (d) => (d.source === "acheteur" ? "Un acheteur" : "Une parcelle") },
            { titre: "Ajouté le", className: "whitespace-nowrap", tri: (d) => d.created_at, rendu: (d) => new Date(d.created_at).toLocaleDateString("fr-FR") },
            {
              titre: "Actions", action: true,
              rendu: (d) => (
                <>
                  {(d.file_url || d.file_path) && (
                    <Button variant="outline" size="sm" className="h-9 gap-2" disabled={downloadingId === d.id} onClick={() => handleDownloadUnified(d)}>
                      {downloadingId === d.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                      Télécharger
                    </Button>
                  )}
                  <Button variant="ghost" size="icon" className="h-9 w-9 text-muted-foreground hover:text-destructive"
                    onClick={() => handleDeleteDocument(d)} aria-label={`Supprimer ${d.title}`} title="Supprimer">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </>
              ),
            },
          ]}
        />

        {/* Dialog Nouveau Document */}
        <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Nouveau Document</DialogTitle>
            </DialogHeader>

            <div className="space-y-4">
              <div>
                <Label htmlFor="type">Type de document *</Label>
                <Select
                  value={newDocument.type}
                  onValueChange={(value) =>
                    setNewDocument({ ...newDocument, type: value })
                  }
                >
                  <SelectTrigger id="type">
                    <SelectValue placeholder="Sélectionner un type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Contrat">Contrat</SelectItem>
                    <SelectItem value="Acte de vente">Acte de vente</SelectItem>
                    <SelectItem value="Plan">Plan</SelectItem>
                    <SelectItem value="Certificat">Certificat</SelectItem>
                    <SelectItem value="Autre">Autre</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="title">Titre *</Label>
                <Input
                  id="title"
                  value={newDocument.title}
                  onChange={(e) =>
                    setNewDocument({ ...newDocument, title: e.target.value })
                  }
                  placeholder="Ex: Contrat de vente parcelle A1"
                />
              </div>

              <div>
                <Label htmlFor="parcelle">Parcelle associée (optionnel)</Label>
                <Select
                  value={newDocument.parcelle_id}
                  onValueChange={(value) =>
                    setNewDocument({ ...newDocument, parcelle_id: value })
                  }
                >
                  <SelectTrigger id="parcelle">
                    <SelectValue placeholder="Sélectionner une parcelle" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Aucune</SelectItem>
                    {parcelles.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        Parcelle {p.numero}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setShowAddDialog(false)}>
                Annuler
              </Button>
              <Button onClick={handleAddDocument}>Ajouter</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
};

export default Documents;
