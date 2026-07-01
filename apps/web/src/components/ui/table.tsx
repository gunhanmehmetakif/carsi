import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Table — DESIGN.md §8.3. Zebra YOK. 44px min satır yüksekliği. Numerik sağa/mono.
 */
export const Table = React.forwardRef<
  HTMLTableElement,
  React.HTMLAttributes<HTMLTableElement>
>(({ className, ...props }, ref) => (
  <div className="w-full overflow-auto">
    <table
      ref={ref}
      className={cn("w-full caption-bottom text-sm", className)}
      {...props}
    />
  </div>
));
Table.displayName = "Table";

export const TableHeader = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <thead
    ref={ref}
    className={cn("bg-core-surface-2", className)}
    {...props}
  />
));
TableHeader.displayName = "TableHeader";

export const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(({ className, ...props }, ref) => (
  <tbody
    ref={ref}
    className={cn("[&_tr:last-child]:border-0", className)}
    {...props}
  />
));
TableBody.displayName = "TableBody";

export const TableRow = React.forwardRef<
  HTMLTableRowElement,
  React.HTMLAttributes<HTMLTableRowElement>
>(({ className, ...props }, ref) => (
  <tr
    ref={ref}
    className={cn(
      "border-b border-core-border transition-colors",
      // 44px satır yüksekliği (DESIGN.md §8.3)
      "min-h-[44px]",
      // Satır hover
      "hover:bg-core-surface-2 dark:hover:bg-[#1E222A]",
      "data-[state=selected]:bg-core-accent-soft",
      className,
    )}
    {...props}
  />
));
TableRow.displayName = "TableRow";

export const TableHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <th
    ref={ref}
    className={cn(
      "h-10 px-4 text-left align-middle",
      // 12px caption, core-muted, semibold, 0.02em tracking (DESIGN.md §4.1)
      "text-xs font-medium text-core-muted tracking-[0.02em]",
      // Sıralanabilir kolon için cursor
      "[&:has([role=button])]:cursor-pointer",
      // Sayısal kolon (ekleyici: className ile)
      className,
    )}
    {...props}
  />
));
TableHead.displayName = "TableHead";

export const TableCell = React.forwardRef<
  HTMLTableCellElement,
  React.TdHTMLAttributes<HTMLTableCellElement>
>(({ className, ...props }, ref) => (
  <td
    ref={ref}
    className={cn(
      "px-4 py-3 align-middle",
      // Numerik hizalama: data-numeric attribute ile aktifleştirilir
      "[&[data-numeric]]:font-mono [&[data-numeric]]:tabular-nums [&[data-numeric]]:text-right",
      className,
    )}
    {...props}
  />
));
TableCell.displayName = "TableCell";
