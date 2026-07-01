import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Skeleton — animate-pulse, core-surface-2 zemini. DESIGN.md §4.9.
 */
export function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("animate-pulse rounded-md bg-core-surface-2", className)}
      {...props}
    />
  );
}
