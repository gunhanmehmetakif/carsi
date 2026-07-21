"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Sheet — sağdan kayan panel (Radix Dialog üzerine, DESIGN.md §8.8 overlay/radius-lg
 * token'larıyla). Randevu detay drawer'ı ilk tüketicisi; genel amaçlı, modül-özel değil.
 *
 * z-index NEDEN 90/95: mobilde `BottomNav` `z-[75]`'te sabit durur (bkz.
 * `core/BottomNav.tsx`) ve nav pill'i `pointer-events-auto`'dur — Sheet eskiden
 * z-50 ile ondan DAHA ALÇAKTA açılıyordu, bu yüzden içeriğin alt kısmındaki
 * butonlar (örn. takvim sheet'inin "Randevu Ekle"si) görsel olarak nav'ın ALTINDA
 * kalıp tıklamayı nav'a kaptırıyordu. Bir modal HER ZAMAN navigasyonun üstünde
 * olmalı — Sidebar'ın daraltılmış-tooltip'i (`z-[80]`) dahil her şeyin üstünde.
 */
export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetPortal = DialogPrimitive.Portal;
export const SheetClose = DialogPrimitive.Close;

export const SheetOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      "fixed inset-0 z-[90]",
      "bg-black/55 dark:bg-black/65 backdrop-blur-[2px]",
      "data-[state=open]:animate-in data-[state=closed]:animate-out",
      "data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
      className,
    )}
    {...props}
  />
));
SheetOverlay.displayName = DialogPrimitive.Overlay.displayName;

export const SheetContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>
>(({ className, children, ...props }, ref) => (
  <SheetPortal>
    <SheetOverlay />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        "fixed right-0 top-0 z-[95] h-full w-full max-w-[440px]",
        "flex flex-col gap-4",
        "bg-core-surface border-l border-core-border",
        "shadow-[0_16px_48px_rgba(16,24,40,.18)] dark:shadow-[0_16px_48px_rgba(0,0,0,.5)]",
        "p-6 overflow-y-auto",
        "data-[state=open]:animate-in data-[state=closed]:animate-out",
        "data-[state=closed]:slide-out-to-right data-[state=open]:slide-in-from-right",
        "data-[state=closed]:duration-200 data-[state=open]:duration-300",
        className,
      )}
      {...props}
    >
      {children}
      <DialogPrimitive.Close className="absolute right-4 top-4 rounded-sm opacity-60 ring-offset-core-bg transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-core-accent/40 focus:ring-offset-2 disabled:pointer-events-none">
        <X className="h-4 w-4 text-core-muted" />
        <span className="sr-only">Kapat</span>
      </DialogPrimitive.Close>
    </DialogPrimitive.Content>
  </SheetPortal>
));
SheetContent.displayName = DialogPrimitive.Content.displayName;

export function SheetHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1.5 text-left", className)} {...props} />;
}
SheetHeader.displayName = "SheetHeader";

export function SheetFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "mt-auto flex flex-col-reverse gap-2 border-t border-core-border pt-4 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}
SheetFooter.displayName = "SheetFooter";

export const SheetTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn("text-lg font-semibold text-core-fg leading-snug tracking-tight font-display", className)}
    {...props}
  />
));
SheetTitle.displayName = DialogPrimitive.Title.displayName;

export const SheetDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description ref={ref} className={cn("text-sm text-core-muted", className)} {...props} />
));
SheetDescription.displayName = DialogPrimitive.Description.displayName;
