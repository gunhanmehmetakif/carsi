"use client";

import * as React from "react";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { cn } from "@/lib/utils";

/**
 * Switch — Radix Switch. Aktif durum: core-accent. DESIGN.md token.
 */
export const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitive.Root
    ref={ref}
    className={cn(
      "peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent",
      "transition-colors",
      // Kapalı zemin
      "bg-core-border-strong",
      // Açık zemin — core-accent
      "data-[state=checked]:bg-core-accent",
      // Light dark
      "dark:bg-core-border dark:data-[state=checked]:bg-core-accent",
      // Focus
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40 focus-visible:ring-offset-2 focus-visible:ring-offset-core-bg",
      // Disabled
      "disabled:cursor-not-allowed disabled:opacity-45",
      // Dokunma hedefi ≥44px (min-w vb. dışarıdan)
      className,
    )}
    {...props}
  >
    <SwitchPrimitive.Thumb
      className={cn(
        "pointer-events-none block h-4 w-4 rounded-full bg-white shadow-sm",
        "transition-transform",
        "data-[state=checked]:translate-x-4 data-[state=unchecked]:translate-x-0",
      )}
    />
  </SwitchPrimitive.Root>
));
Switch.displayName = SwitchPrimitive.Root.displayName;
