import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * Badge / StatusBadge — DESIGN.md §8.5. Pill, 12px/600, soft zemin + koyu metin.
 * Varyantlar: aktif | beklemede | donduruldu | pasif
 */
const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold tracking-[0.02em] transition-colors select-none",
  {
    variants: {
      variant: {
        aktif: "bg-core-success-soft text-core-success",
        beklemede: "bg-core-warn-soft text-core-warn",
        donduruldu: "bg-core-danger-soft text-core-danger",
        pasif: "bg-core-surface-2 text-core-muted",
      },
    },
    defaultVariants: { variant: "pasif" },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {
  /** İsteğe bağlı durum noktası göster (6px) */
  dot?: boolean;
}

export function Badge({ className, variant, dot, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props}>
      {dot && (
        <span
          className="inline-block h-1.5 w-1.5 rounded-full bg-current shrink-0"
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}

/** StatusBadge — Badge alias (aynı bileşen, farklı import adı). */
export const StatusBadge = Badge;

export { badgeVariants };
