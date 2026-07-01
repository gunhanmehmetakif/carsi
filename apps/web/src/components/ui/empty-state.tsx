import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * EmptyState — DESIGN.md §8.10.
 * Dikey ortalı: ikon (muted) → H3 başlık (fg) → açıklama (muted, maks 48ch) → CTA.
 * Stok illüstrasyon / hand-drawn insan YOK; nötr geometrik ikon.
 */
export interface EmptyStateProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Lucide ikon bileşeni (import edilerek verilir) */
  ikon?: LucideIcon;
  /** Zorunlu: kısa ve net başlık */
  baslik: string;
  /** Opsiyonel açıklama (maks 48ch) */
  aciklama?: string;
  /** Opsiyonel CTA — Button veya herhangi bir ReactNode */
  aksiyon?: React.ReactNode;
}

export function EmptyState({
  ikon: Ikon,
  baslik,
  aciklama,
  aksiyon,
  className,
  ...props
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-4 py-16 text-center",
        className,
      )}
      {...props}
    >
      {Ikon && (
        <Ikon
          className="h-10 w-10 text-core-muted"
          strokeWidth={1.5}
          aria-hidden="true"
        />
      )}
      <div className="flex flex-col gap-1.5">
        <h3 className="text-base font-semibold text-core-fg font-display">
          {baslik}
        </h3>
        {aciklama && (
          <p className="text-sm text-core-muted max-w-[48ch] mx-auto">
            {aciklama}
          </p>
        )}
      </div>
      {aksiyon && <div>{aksiyon}</div>}
    </div>
  );
}
