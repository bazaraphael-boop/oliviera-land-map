import { useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

export interface Colonne<T> {
  titre: string;
  rendu: (ligne: T) => ReactNode;
  /** Valeur de tri : sans elle, la colonne n'est pas triable. */
  tri?: (ligne: T) => string | number | null | undefined;
  /** Montants et quantités : alignés à droite, chiffres de même largeur. */
  nombre?: boolean;
  /** Boutons et menus : à droite, sans titre visible. */
  action?: boolean;
  /** Sur téléphone, la colonne disparaît quand cette fonction renvoie vrai (valeur vide, par exemple). */
  cacheeSurTelephone?: (ligne: T) => boolean;
  className?: string;
}

interface Props<T> {
  /** Ce que contient le tableau, lu par les lecteurs d'écran. */
  nom: string;
  /** La première colonne identifie la ligne : elle sert de titre sur téléphone. */
  colonnes: Colonne<T>[];
  lignes: T[];
  cle: (ligne: T) => string;
  /** Mot utilisé sous le tableau : « 50 sur 378 parcelles ». */
  unite: [un: string, plusieurs: string];
  vide: ReactNode;
  onLigne?: (ligne: T) => void;
  /** Ligne qui demande une correction. */
  alerte?: (ligne: T) => boolean;
  /** Terrain donné à titre gratuit : ligne violette, pour le repérer d'un coup d'œil. */
  gratuit?: (ligne: T) => boolean;
  selection?: { choisie: (ligne: T) => boolean; basculer: (ligne: T) => void; libelle: (ligne: T) => string };
  parPage?: number;
  /** Quand ce texte change (filtre, recherche), on revient au début de la liste. */
  filtre?: string;
}

const FOND_GRATUIT = "bg-violet-100/70 hover:bg-violet-100 dark:bg-violet-500/15 dark:hover:bg-violet-500/25";

/** L'application enregistre « onereux » pour un terrain donné à titre gratuit. */
export const estGratuit = (t: { sale_type?: string | null; status?: string | null; buyer_name?: string | null }) =>
  (t.sale_type === "onereux" || t.sale_type === "onéreux") && !(t.status === "disponible" && !t.buyer_name);

const comparer = (a: string | number | null | undefined, b: string | number | null | undefined) => {
  const videA = a === null || a === undefined || a === "";
  const videB = b === null || b === undefined || b === "";
  if (videA || videB) return videA === videB ? 0 : videA ? 1 : -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "fr", { numeric: true, sensitivity: "base" });
};

/** Le tableau de toute l'application : mêmes titres, mêmes hauteurs, mêmes gestes partout. */
export function Tableau<T>({
  nom, colonnes, lignes, cle, unite, vide, onLigne, alerte, gratuit, selection, parPage = 50, filtre = "",
}: Props<T>) {
  const telephone = useIsMobile();
  const [tri, setTri] = useState<{ colonne: number; descendant: boolean } | null>(null);
  const [limite, setLimite] = useState(parPage);
  useEffect(() => setLimite(parPage), [filtre, parPage]);

  const triees = useMemo(() => {
    const valeur = tri && colonnes[tri.colonne]?.tri;
    if (!valeur) return lignes;
    return [...lignes].sort((a, b) => {
      const [x, y] = [valeur(a), valeur(b)];
      const vides = [x, y].some((v) => v === null || v === undefined || v === "");
      // Les cases vides restent en bas dans les deux sens.
      return comparer(x, y) * (tri.descendant && !vides ? -1 : 1);
    });
    // Les colonnes sont recréées à chaque affichage ; leur position suffit à identifier le tri.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lignes, tri]);
  const visibles = triees.slice(0, limite);

  const trier = (i: number) =>
    setTri((t) => (t?.colonne !== i ? { colonne: i, descendant: false } : t.descendant ? null : { colonne: i, descendant: true }));

  // Un clic sur un bouton, une case ou un lien de la ligne ne doit pas ouvrir la ligne.
  const clicLigne = (ligne: T) => ({
    onClick: (e: { target: EventTarget }) => {
      if (!(e.target as HTMLElement).closest("button, a, input, select, label, [role=menuitem], [role=dialog]")) onLigne?.(ligne);
    },
  });
  const clavier = (ligne: T) => (e: KeyboardEvent) => {
    if (e.key === "Enter" && e.target === e.currentTarget) onLigne?.(ligne);
  };
  const teinte = (ligne: T) =>
    gratuit?.(ligne) ? FOND_GRATUIT : alerte?.(ligne) ? "bg-destructive/5 hover:bg-destructive/10" : undefined;
  const caseACocher = (ligne: T) => selection && (
    <Checkbox checked={selection.choisie(ligne)} onCheckedChange={() => selection.basculer(ligne)} aria-label={selection.libelle(ligne)} />
  );

  if (lignes.length === 0) {
    return <div className="rounded-xl border border-dashed border-border px-4 py-12 text-center text-sm text-muted-foreground">{vide}</div>;
  }

  const [titre, ...autres] = colonnes;

  return (
    <div>
      {telephone ? (
        <ul aria-label={nom} className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {visibles.map((l) => (
            <li key={cle(l)} {...(onLigne && clicLigne(l))} className={cn("px-4 py-3.5 text-sm", onLigne && "cursor-pointer active:bg-muted/50", teinte(l))}>
              <div className="flex items-start gap-3">
                {selection && <span className="mt-0.5">{caseACocher(l)}</span>}
                <div className="min-w-0 flex-1 text-base">{titre.rendu(l)}</div>
              </div>
              <dl className="mt-2 space-y-1.5">
                {autres.filter((c) => !c.action && !c.cacheeSurTelephone?.(l)).map((c) => (
                  <div key={c.titre} className="flex items-start justify-between gap-4">
                    <dt className="shrink-0 text-muted-foreground">{c.titre}</dt>
                    <dd className={cn("min-w-0 text-right", c.nombre && "tabular-nums")}>{c.rendu(l)}</dd>
                  </div>
                ))}
              </dl>
              {autres.filter((c) => c.action && !c.cacheeSurTelephone?.(l)).map((c) => (
                <div key={c.titre} className="mt-3 flex flex-wrap justify-end gap-2">{c.rendu(l)}</div>
              ))}
            </li>
          ))}
        </ul>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table aria-label={nom} className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50">
              <tr>
                {selection && <th scope="col" className="w-10 pl-4"><span className="sr-only">Sélection</span></th>}
                {colonnes.map((c, i) => {
                  const actif = tri?.colonne === i;
                  const Fleche = !actif ? ArrowUpDown : tri.descendant ? ArrowDown : ArrowUp;
                  return (
                    <th key={c.titre} scope="col"
                      aria-sort={c.tri ? (actif ? (tri.descendant ? "descending" : "ascending") : "none") : undefined}
                      className={cn("whitespace-nowrap px-4 py-3 font-medium text-foreground/80", (c.nombre || c.action) && "text-right", c.className)}>
                      {c.action ? <span className="sr-only">{c.titre}</span> : c.tri ? (
                        <button type="button" onClick={() => trier(i)} title={`Trier par ${c.titre.toLowerCase()}`}
                          className={cn("group -mx-1 inline-flex items-center gap-1.5 rounded px-1 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            actif && "font-semibold text-foreground", c.nombre && "flex-row-reverse")}>
                          {c.titre}
                          <Fleche aria-hidden className={cn("h-3.5 w-3.5", !actif && "opacity-40 group-hover:opacity-100")} />
                        </button>
                      ) : c.titre}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visibles.map((l) => (
                <tr key={cle(l)} {...(onLigne && { ...clicLigne(l), tabIndex: 0, onKeyDown: clavier(l) })}
                  className={cn("transition-colors hover:bg-muted/50 focus-visible:bg-muted focus-visible:outline-none",
                    onLigne && "cursor-pointer", teinte(l))}>
                  {selection && <td className="w-10 pl-4 align-middle">{caseACocher(l)}</td>}
                  {colonnes.map((c) => (
                    <td key={c.titre} className={cn("px-4 py-3 align-middle", c.nombre && "whitespace-nowrap text-right tabular-nums", c.action && "text-right", c.className)}>
                      {c.action ? <div className="flex items-center justify-end gap-1">{c.rendu(l)}</div> : c.rendu(l)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <p aria-live="polite" className="tabular-nums">
          {visibles.length < lignes.length ? `${visibles.length} sur ` : ""}
          {lignes.length.toLocaleString("fr-FR")} {unite[lignes.length > 1 ? 1 : 0]}
        </p>
        {visibles.length < lignes.length && (
          <div className="flex gap-2">
            <Button variant="outline" className="h-10" onClick={() => setLimite((n) => n + parPage)}>
              Afficher {Math.min(parPage, lignes.length - visibles.length)} de plus
            </Button>
            <Button variant="ghost" className="h-10" onClick={() => setLimite(lignes.length)}>Tout afficher</Button>
          </div>
        )}
      </div>
    </div>
  );
}

const COULEURS = {
  vert: "bg-emerald-600",
  orange: "bg-amber-500",
  rouge: "bg-red-600",
  bleu: "bg-blue-600",
  gris: "bg-muted-foreground/50",
  violet: "bg-violet-600",
} as const;

/** Un état : toujours une couleur et un mot, jamais la couleur seule. */
export const Etat = ({ couleur, children }: { couleur: keyof typeof COULEURS; children: ReactNode }) => (
  <span className="inline-flex items-center gap-2 whitespace-nowrap">
    <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", COULEURS[couleur])} />
    {children}
  </span>
);

/** Information principale d'une ligne, avec un détail facultatif dessous. */
export const Principal = ({ children, detail }: { children: ReactNode; detail?: ReactNode }) => (
  <>
    <span className="block break-words font-semibold text-foreground">{children}</span>
    {detail && <span className="mt-0.5 block break-words text-sm text-muted-foreground">{detail}</span>}
  </>
);

/** Le mot « Gratuit », toujours dans la même couleur. */
export const Gratuit = ({ children = "Gratuit" }: { children?: ReactNode }) => (
  <span className="font-medium text-violet-800 dark:text-violet-300">{children}</span>
);

/** Case sans valeur. */
export const Rien = () => <span className="text-muted-foreground">—</span>;

/** Montant sans unité : l'unité est dans le titre de la colonne. */
export const montant = (n: number | null | undefined) => Number(n || 0).toLocaleString("fr-FR");
