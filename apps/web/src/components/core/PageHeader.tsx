import * as React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * PageHeader — standart modül/sayfa başlığı (FRONTEND.md §3 "Standart Modül
 * Sayfa İskeleti": [geri] + H1 + sağ üstte aksiyon çubuğu). Aksiyon butonları
 * çağıran sayfada `useAbility().can()` ile koşullu render edilir.
 *
 * `geri` prop'u NEDEN VAR: geri navigasyonu eskiden her sayfa `aksiyon` slotuna
 * elle gömüyordu (duyurular böyle yapıyordu), bu yüzden bazı sayfalarda hiç yoktu
 * ve kullanıcı alt sayfada mahsur kalıyordu. Desen bileşene taşındı → tek yerde
 * tanımlı, her sayfada aynı görünür, unutulamaz.
 *
 * Kural (MODULE-STANDARD §1.18): hub'ı olan bir modülün HER alt sayfası `geri`
 * verir ve hub'a döner. `router.back()` DEĞİL bir `yol` alır — tarayıcı geçmişi
 * kullanıcının nereden geldiğine bağlıdır, hiyerarşi ise deterministiktir.
 */
export interface PageHeaderGeri {
  /** Gidilecek yol — daima hiyerarşik üst sayfa (tarayıcı geçmişi değil). */
  yol: string;
  /** Ekran okuyucu etiketi; görsel metin daima "Geri". */
  etiket?: string;
}

export interface PageHeaderProps {
  baslik: string;
  aciklama?: string;
  /** Üst sayfaya dönüş — başlığın soluna yerleşir. */
  geri?: PageHeaderGeri;
  /** Sağ üst aksiyon çubuğu (grant'a göre render edilir). */
  aksiyon?: React.ReactNode;
  className?: string;
}

export function PageHeader({
  baslik,
  aciklama,
  geri,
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
      <div className="flex min-w-0 items-start gap-3">
        {geri ? (
          <Link
            href={geri.yol}
            aria-label={geri.etiket ?? "Geri"}
            className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-core-border bg-core-surface text-core-muted transition-colors hover:bg-core-surface-2 hover:text-core-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
          </Link>
        ) : null}
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-core-fg">
            {baslik}
          </h1>
          {aciklama ? (
            <p className="mt-1 text-sm text-core-muted">{aciklama}</p>
          ) : null}
        </div>
      </div>
      {aksiyon ? <div className="flex items-center gap-2">{aksiyon}</div> : null}
    </div>
  );
}
