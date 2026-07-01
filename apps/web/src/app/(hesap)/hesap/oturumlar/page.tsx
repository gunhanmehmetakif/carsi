"use client";

/**
 * /hesap/oturumlar — Aktif cihaz/oturum yönetimi (FRONTEND.md §6.F.3, §6.C.6).
 * meApi.oturumlar / meApi.oturumKapat.
 * "Bu cihaz" rozeti; uzaktan kapatma.
 * Kapatılan oturumda session.revoked realtime olayı socket'i düşürür.
 */

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Monitor,
  Smartphone,
  Globe,
  LogOut,
  AlertCircle,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { tr } from "date-fns/locale";

import { meApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/query/keys";
import { PageHeader } from "@/components/core/PageHeader";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/core/ConfirmDialog";
import { EmptyState } from "@/components/ui/empty-state";
import type { OturumDto } from "@kodbox/shared-types";

// ── Yardımcılar ────────────────────────────────────────────────────────────────

function uaIkon(ua: string | null): React.ReactNode {
  if (!ua) return <Globe className="h-5 w-5 text-core-muted" aria-hidden />;
  const lower = ua.toLowerCase();
  if (
    lower.includes("mobile") ||
    lower.includes("android") ||
    lower.includes("iphone")
  ) {
    return <Smartphone className="h-5 w-5 text-core-muted" aria-hidden />;
  }
  return <Monitor className="h-5 w-5 text-core-muted" aria-hidden />;
}

function uaEtiket(ua: string | null): string {
  if (!ua) return "Bilinmeyen cihaz";
  const lower = ua.toLowerCase();
  if (lower.includes("chrome") && !lower.includes("edge")) return "Chrome";
  if (lower.includes("firefox")) return "Firefox";
  if (lower.includes("safari") && !lower.includes("chrome")) return "Safari";
  if (lower.includes("edge")) return "Edge";
  if (lower.includes("mobile")) return "Mobil tarayıcı";
  return "Tarayıcı";
}

function formatAktivite(iso: string | null | undefined): string {
  if (!iso) return "Bilinmiyor";
  try {
    return formatDistanceToNow(new Date(iso), {
      addSuffix: true,
      locale: tr,
    });
  } catch {
    return "Bilinmiyor";
  }
}

// ── Oturum Kartı ─────────────────────────────────────────────────────────────

function OturumKarti({
  oturum,
  onKapat,
  kapatiliyor,
}: {
  oturum: OturumDto;
  onKapat: () => void;
  kapatiliyor: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-md border border-core-border bg-core-surface p-4">
      <div className="flex items-start gap-3 min-w-0">
        <div className="mt-0.5 shrink-0">{uaIkon(oturum.userAgent)}</div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-core-fg">
              {uaEtiket(oturum.userAgent)}
            </span>
            {oturum.buCihaz && (
              <Badge variant="aktif" dot>
                Bu cihaz
              </Badge>
            )}
          </div>
          {oturum.ip && (
            <p className="mt-0.5 font-mono text-xs text-core-muted">
              {oturum.ip}
            </p>
          )}
          <p className="mt-1 text-xs text-core-muted">
            Son aktivite: {formatAktivite(oturum.sonAktiviteAt)}
          </p>
        </div>
      </div>

      {!oturum.buCihaz && (
        <Button
          variant="secondary"
          size="sm"
          onClick={onKapat}
          disabled={kapatiliyor}
          className="min-h-[44px] shrink-0"
          aria-label="Oturumu kapat"
        >
          <LogOut className="h-4 w-4" />
          <span className="hidden sm:inline">Kapat</span>
        </Button>
      )}
    </div>
  );
}

// ── Bileşen ──────────────────────────────────────────────────────────────────

export default function HesapOturumlarPage() {
  const queryClient = useQueryClient();
  const [kapatilacakId, setKapatilacakId] = useState<string | null>(null);
  const [tumunuOnay, setTumunuOnay] = useState(false);

  const {
    data: oturumlar = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: queryKeys.oturumlar(),
    queryFn: meApi.oturumlar,
  });

  const { mutate: kapat, isPending: kapatiliyor } = useMutation({
    mutationFn: (id: string) => meApi.oturumKapat(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.oturumlar() });
      setKapatilacakId(null);
      toast.success("Oturum kapatıldı.");
    },
    onError: (err: Error) => {
      toast.error("Oturum kapatılamadı", { description: err.message });
    },
  });

  const { mutate: tumunuKapat, isPending: tumunuKapatiliyor } = useMutation({
    mutationFn: async () => {
      const diger = (oturumlar as OturumDto[]).filter((o) => !o.buCihaz);
      await Promise.all(diger.map((o) => meApi.oturumKapat(o.id)));
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.oturumlar() });
      setTumunuOnay(false);
      toast.success("Tüm diğer oturumlar kapatıldı.");
    },
    onError: (err: Error) => {
      toast.error("İşlem başarısız", { description: err.message });
    },
  });

  const digerSayi = (oturumlar as OturumDto[]).filter((o) => !o.buCihaz).length;

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Oturumlar"
        aciklama="Hesabınıza bağlı aktif cihazlar."
        aksiyon={
          digerSayi > 0 ? (
            <Button
              variant="secondary"
              size="md"
              onClick={() => setTumunuOnay(true)}
              disabled={tumunuKapatiliyor}
            >
              <LogOut className="h-4 w-4" />
              Diğerlerini Kapat ({digerSayi})
            </Button>
          ) : undefined
        }
      />

      {isLoading && (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-20 rounded-md" />
          ))}
        </div>
      )}

      {isError && (
        <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
          <p className="flex items-center gap-2 text-sm text-core-danger">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
            Oturumlar yüklenemedi. Lütfen sayfayı yenileyin.
          </p>
        </div>
      )}

      {!isLoading && !isError && (oturumlar as OturumDto[]).length === 0 && (
        <EmptyState
          ikon={ShieldCheck}
          baslik="Aktif oturum yok"
          aciklama="Hesabınıza bağlı herhangi bir oturum bulunmuyor."
        />
      )}

      {!isLoading && !isError && (oturumlar as OturumDto[]).length > 0 && (
        <div className="space-y-3">
          {(oturumlar as OturumDto[]).map((o) => (
            <OturumKarti
              key={o.id}
              oturum={o}
              onKapat={() => setKapatilacakId(o.id)}
              kapatiliyor={kapatiliyor && kapatilacakId === o.id}
            />
          ))}
        </div>
      )}

      {/* Tekil kapatma onayı */}
      <ConfirmDialog
        open={kapatilacakId !== null}
        onOpenChange={(o) => !o && setKapatilacakId(null)}
        baslik="Oturumu kapat"
        aciklama="Bu cihazdaki oturum kapatılacak; o cihazdan tekrar giriş yapılması gerekecek."
        onayButonu="Kapat"
        onConfirm={() => {
          if (kapatilacakId) kapat(kapatilacakId);
        }}
      />

      {/* Tüm diğerlerini kapat onayı */}
      <ConfirmDialog
        open={tumunuOnay}
        onOpenChange={(o) => !o && setTumunuOnay(false)}
        baslik="Diğer oturumları kapat"
        aciklama={`${digerSayi} oturum kapatılacak. Bu cihaz dışındaki tüm girişlerde tekrar giriş gerekecek.`}
        onayButonu="Tümünü Kapat"
        yikici
        onConfirm={() => tumunuKapat()}
      />
    </div>
  );
}
