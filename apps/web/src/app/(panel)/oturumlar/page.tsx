"use client";

/**
 * /oturumlar — Aktif oturum/cihaz listesi (FRONTEND.md §6.C.6).
 * meApi.oturumlar / meApi.oturumKapat. "Bu cihaz" rozeti.
 * Oturum kapatılınca realtime (session.revoked) ile socket düşer.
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
import { Separator } from "@/components/ui/separator";
import { ConfirmDialog } from "@/components/core/ConfirmDialog";
import { EmptyState } from "@/components/ui/empty-state";
import type { OturumDto } from "@kodbox/shared-types";

// ── Yardımcılar ────────────────────────────────────────────────────────────────

function userAgentIkon(ua: string | null): React.ReactNode {
  if (!ua) return <Globe className="h-5 w-5 text-core-muted" aria-hidden />;
  const lower = ua.toLowerCase();
  if (lower.includes("mobile") || lower.includes("android") || lower.includes("iphone")) {
    return <Smartphone className="h-5 w-5 text-core-muted" aria-hidden />;
  }
  return <Monitor className="h-5 w-5 text-core-muted" aria-hidden />;
}

function userAgentEtiket(ua: string | null): string {
  if (!ua) return "Bilinmeyen cihaz";
  const lower = ua.toLowerCase();
  if (lower.includes("chrome")) return "Chrome";
  if (lower.includes("firefox")) return "Firefox";
  if (lower.includes("safari") && !lower.includes("chrome")) return "Safari";
  if (lower.includes("edge")) return "Edge";
  if (lower.includes("mobile")) return "Mobil tarayıcı";
  return "Tarayıcı";
}

function formatSonAktivite(iso: string | null | undefined): string {
  if (!iso) return "Bilinmiyor";
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true, locale: tr });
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
        <div className="mt-0.5 shrink-0">
          {userAgentIkon(oturum.userAgent)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-sm text-core-fg">
              {userAgentEtiket(oturum.userAgent)}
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
            Son aktivite: {formatSonAktivite(oturum.sonAktiviteAt)}
          </p>
        </div>
      </div>

      {!oturum.buCihaz && (
        <Button
          variant="secondary"
          size="sm"
          onClick={onKapat}
          disabled={kapatiliyor}
          className="shrink-0 min-w-[44px]"
          aria-label="Bu oturumu kapat"
        >
          <LogOut className="h-4 w-4" />
          <span className="hidden sm:inline">Kapat</span>
        </Button>
      )}
    </div>
  );
}

// ── Bileşen ──────────────────────────────────────────────────────────────────

export default function OturumlarPage() {
  const queryClient = useQueryClient();
  const [kapatilacakId, setKapatilacakId] = useState<string | null>(null);
  const [tumunuKapat, setTumunuKapat] = useState(false);

  const {
    data: oturumlar = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: queryKeys.oturumlar(),
    queryFn: meApi.oturumlar,
  });

  const { mutate: oturumKapat, isPending: kapatiliyor } = useMutation({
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

  // Diğer tüm oturumları kapat
  const { mutate: tumunuKapatMutation, isPending: tumunuKapatiliyor } =
    useMutation({
      mutationFn: async () => {
        const digerler = (oturumlar as OturumDto[]).filter(
          (o) => !o.buCihaz,
        );
        await Promise.all(digerler.map((o) => meApi.oturumKapat(o.id)));
      },
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.oturumlar() });
        setTumunuKapat(false);
        toast.success("Tüm diğer oturumlar kapatıldı.");
      },
      onError: (err: Error) => {
        toast.error("İşlem başarısız", { description: err.message });
      },
    });

  const digerOturumSayisi = (oturumlar as OturumDto[]).filter(
    (o) => !o.buCihaz,
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Oturumlar"
        aciklama="Hesabınıza bağlı aktif cihazlar ve oturumlar."
        aksiyon={
          digerOturumSayisi > 0 ? (
            <Button
              variant="secondary"
              size="md"
              onClick={() => setTumunuKapat(true)}
              disabled={tumunuKapatiliyor}
            >
              <LogOut className="h-4 w-4" />
              Diğerlerini Kapat ({digerOturumSayisi})
            </Button>
          ) : null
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
            Oturumlar yüklenemedi.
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
          {(oturumlar as OturumDto[]).map((oturum) => (
            <OturumKarti
              key={oturum.id}
              oturum={oturum}
              onKapat={() => setKapatilacakId(oturum.id)}
              kapatiliyor={kapatiliyor && kapatilacakId === oturum.id}
            />
          ))}
        </div>
      )}

      {/* Tekil oturum kapatma onayı */}
      <ConfirmDialog
        open={kapatilacakId !== null}
        onOpenChange={(o) => !o && setKapatilacakId(null)}
        baslik="Oturumu kapat"
        aciklama="Bu cihazın oturumu kapatılacak. Söz konusu cihazdan tekrar giriş yapılması gerekecek."
        onayButonu="Kapat"
        yikici={false}
        onConfirm={() => {
          if (kapatilacakId) oturumKapat(kapatilacakId);
        }}
      />

      {/* Tüm diğer oturumları kapat onayı */}
      <ConfirmDialog
        open={tumunuKapat}
        onOpenChange={(o) => !o && setTumunuKapat(false)}
        baslik="Diğer oturumları kapat"
        aciklama={`${digerOturumSayisi} oturum kapatılacak. Bu cihaz dışındaki tüm oturumlarda tekrar giriş gerekecek.`}
        onayButonu="Tümünü Kapat"
        yikici
        onConfirm={() => tumunuKapatMutation()}
      />
    </div>
  );
}
