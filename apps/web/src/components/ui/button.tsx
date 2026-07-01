import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * Buton — DESIGN.md §8.6 (primary/secondary/ghost/destructive).
 * shadcn deseni; varyantlar Core token'larından (renk uydurma yok).
 */
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-sm text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40 disabled:pointer-events-none disabled:opacity-45",
  {
    variants: {
      variant: {
        primary: "bg-core-accent text-white hover:bg-core-accent-hover",
        secondary:
          "bg-core-surface border border-core-border text-core-fg hover:bg-core-surface-2 hover:border-core-border-strong",
        ghost: "bg-transparent text-core-accent hover:bg-core-accent-soft",
        destructive: "bg-core-danger text-white hover:opacity-90",
      },
      size: {
        sm: "h-7 px-3",
        md: "h-9 px-4",
        lg: "h-11 px-4",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        ref={ref}
        className={cn(buttonVariants({ variant, size }), className)}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";

export { buttonVariants };
