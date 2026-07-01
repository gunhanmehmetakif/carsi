import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Input — DESIGN.md §8.7.
 * Focus ring: core-accent. Hata için className prop'u (border-core-danger vb.).
 */
export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type}
      ref={ref}
      suppressHydrationWarning
      className={cn(
        // Boyut / şekil
        "h-9 w-full rounded-sm px-3 text-sm",
        // Renkler — light
        "bg-core-surface border border-core-border text-core-fg placeholder:text-core-muted",
        // Renkler — dark
        "dark:bg-core-surface-2",
        // Focus
        "focus:outline-none focus:border-core-accent focus:ring-2 focus:ring-core-accent/30",
        // Disabled
        "disabled:cursor-not-allowed disabled:opacity-45",
        // Dışarıdan gelen sınıf (hata: border-core-danger bg-core-danger-soft vb.)
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = "Input";
