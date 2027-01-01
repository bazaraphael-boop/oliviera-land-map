import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface Chiffre {
  titre: string;
  valeur: ReactNode;
  detail?: ReactNode;
  onClick?: () => void;
}

/** Bandeau de chiffres clés, le même sur toutes les pages. */
export const Chiffres = ({ chiffres, className }: { chiffres: Chiffre[]; className?: string }) => (
  <div className={cn("grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border", chiffres.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-4", className)}>
    {chiffres.map(({ titre, valeur, detail, onClick }, i) => {
      const contenu = (
        <>
          <span className="block text-sm text-muted-foreground">{titre}</span>
          <span className="mt-0.5 block text-xl font-semibold tabular-nums text-foreground">{valeur}</span>
          {detail && <span className="mt-0.5 block text-sm text-muted-foreground">{detail}</span>}
        </>
      );
      const style = cn("min-w-0 bg-card px-4 py-3.5 text-left", chiffres.length % 2 === 1 && i === chiffres.length - 1 && "col-span-2 lg:col-span-1");
      return onClick
        ? <button key={titre} type="button" onClick={onClick} className={cn(style, "transition-colors hover:bg-muted/60 focus-visible:bg-muted focus-visible:outline-none")}>{contenu}</button>
        : <div key={titre} className={style}>{contenu}</div>;
    })}
  </div>
);

/** Part occupée d'un total. Passe au rouge quand tout est pris. */
export const Jauge = ({ valeur, total, libelle }: { valeur: number; total: number; libelle: string }) => {
  const part = total > 0 ? Math.min(100, (valeur / total) * 100) : 0;
  return (
    <div role="img" aria-label={libelle} className="h-2 w-full overflow-hidden rounded-full bg-muted">
      <div className={cn("h-full rounded-full", part >= 100 ? "bg-destructive" : "bg-secondary")} style={{ width: `${part}%` }} />
    </div>
  );
};
