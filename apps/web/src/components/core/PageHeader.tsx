import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * PageHeader — standart modül/sayfa başlığı (FRONTEND.md §3 "Standart Modül
 * Sayfa İskeleti": H1 + sağ üstte aksiyon çubuğu). Aksiyon butonları çağıran
 * sayfada `useAbility().can()` ile koşullu render edilecek (Faz 1).
 */
export interface PageHeaderProps {
  baslik: string;
  aciklama?: string;
  /** Sağ üst aksiyon çubuğu (grant'a göre render edilir). */
  aksiyon?: React.ReactNode;
  className?: string;
}

export function PageHeader({
  baslik,
  aciklama,
  aksiyon,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 border-b border-core-border pb-4 sm:flex-row sm:items-start sm:justify-between",
        className,
      )}
    >
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-core-fg">
          {baslik}
        </h1>
        {aciklama ? (
          <p className="mt-1 text-sm text-core-muted">{aciklama}</p>
        ) : null}
      </div>
      {aksiyon ? <div className="flex items-center gap-2">{aksiyon}</div> : null}
    </div>
  );
}
