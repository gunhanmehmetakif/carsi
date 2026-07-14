"use client";

/**
 * / — Firma Genel Bakış (FRONTEND.md §6.C.1).
 *
 * - Apex host kontrolü: kodbox.com.tr üzerindeyse Landing bileşeni render et.
 *   Landing.tsx auth+landing agent tarafından sağlanır; yoksa panel görünür.
 * - Firma logo + ad (firmaApi.getProfil)
 * - Erişilebilir modül kartları (moduleManifests + useAbility, yetkisizse yok)
 * - tenant_admin: kullanıcı/limit stat kartı
 * - Realtime özet (garson çağrısı)
 */

import {
  useEffect,
  useState,
  type ComponentType,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Image from "next/image";
import Link from "next/link";
import { Building2, ExternalLink, AlertCircle, Users } from "lucide-react";

import { firmaApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/query/keys";
import { useAbility } from "@/lib/ability";
import { useAuthStore } from "@/lib/store";
import { useRealtime } from "@/lib/realtime";
import { moduleManifests } from "@/lib/manifests";
import { resolveHost } from "@/lib/host/resolve";
import { PageHeader } from "@/components/core/PageHeader";
import { StatCard } from "@/components/core/StatCard";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";

// ── Landing (auth+landing agent sağlar) ───────────────────────────────────────

/**
 * Landing bileşenini güvenli biçimde dinamik yükler.
 * Modül bulunamazsa (henüz oluşturulmadıysa) sessizce null döner.
 */
function SafeLanding() {
  const [Comp, setComp] = useState<ComponentType | null>(null);
  const [tried, setTried] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore – Landing.tsx auth+landing agent tarafından sağlanır
    import("@/components/marketing/Landing")
      .then((m: { default: ComponentType }) => setComp(() => m.default))
      .catch(() => {
        /* Landing yok — panel göster */
      })
      .finally(() => setTried(true));
  }, []);

  if (!tried) return null;
  if (!Comp) return null;
  const C = Comp;
  return <C />;
}

// ── Firma Genel Bakış İçeriği ─────────────────────────────────────────────────

function FirmaGenelBakisContent() {
  const ability = useAbility();
  const currentUser = useAuthStore((s) => s.currentUser);
  const isTenantAdmin = currentUser?.role === "tenant_admin";
  const queryClient = useQueryClient();

  const {
    data: profil,
    isLoading,
    isError,
  } = useQuery({
    queryKey: queryKeys.firmaProfil(),
    queryFn: firmaApi.getProfil,
  });

  // Realtime: modül özetlerini güncelle
  useRealtime("qr.garson_cagri.yeni", () => {
    void queryClient.invalidateQueries({
      queryKey: queryKeys.qr.garsonCagri(),
    });
  });

  // Entitlement ∩ Grant + modül durumu filtreli modüller (ability.gorunur: joker
  // manifest cap'i simetrik eşleşir, dondurulmuş modülün yazma cap'i düşer)
  const accessibleModules = moduleManifests.filter((m) =>
    m.sidebar.sayfalar.some((p) => {
      const cap = p.capability ?? p.icOzellik;
      return cap ? ability.gorunur(cap) : true;
    }),
  );

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4">
          <Skeleton className="h-14 w-14 rounded-md" />
          <div className="space-y-2">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-32" />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 rounded-md" />
          ))}
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
        <p className="flex items-center gap-2 text-sm text-core-danger">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
          Firma bilgileri yüklenemedi. Lütfen sayfayı yenileyin.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <PageHeader
        baslik={profil?.ad ?? "Firma Paneli"}
        aciklama="Firmanızın günlük nabzı."
      />

      {/* Firma karşılama satırı */}
      <div className="flex items-center gap-4">
        {profil?.logoUrl ? (
          <Image
            src={profil.logoUrl}
            alt={profil.ad}
            width={56}
            height={56}
            className="rounded-md border border-core-border object-contain"
          />
        ) : (
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md border border-core-border bg-core-surface-2">
            <Building2
              className="h-7 w-7 text-core-muted"
              strokeWidth={1.5}
              aria-hidden
            />
          </div>
        )}
        <div>
          <p className="font-display text-lg font-semibold text-core-fg">
            {profil?.ad}
          </p>
          {profil?.slug && (
            <p className="text-sm text-core-muted">
              {profil.slug}.kodbox.com.tr
            </p>
          )}
        </div>
      </div>

      {/* tenant_admin: kullanıcı/limit özet kartı */}
      {isTenantAdmin && profil && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <StatCard
            etiket="Kullanıcılar"
            deger={`${profil.aktifKullaniciSayisi} / ${profil.kullaniciLimiti}`}
          />
        </div>
      )}

      {/* Modül kartları */}
      {accessibleModules.length > 0 ? (
        <section>
          <h2 className="mb-4 text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">
            Modülleriniz
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {accessibleModules.map((mod) => {
              // Modülün ana sayfası (hub, §1.18) varsa oraya; yoksa (tek sayfalık
              // modül — hub'dan muaf) ilk sayfasına.
              const hedef = mod.sidebar.anaSayfa ?? mod.sidebar.sayfalar[0]?.yol;
              const visibleCount = mod.sidebar.sayfalar.filter((p) => {
                const cap = p.capability ?? p.icOzellik;
                return cap ? ability.gorunur(cap) : true;
              }).length;

              return (
                <Card
                  key={mod.id}
                  className="transition-colors hover:border-core-border-strong"
                >
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">{mod.ad}</CardTitle>
                    {visibleCount > 1 && (
                      <CardDescription className="text-xs">
                        {visibleCount} erişilebilir sayfa
                      </CardDescription>
                    )}
                  </CardHeader>
                  <CardContent>
                    <Button
                      asChild
                      variant="ghost"
                      size="sm"
                      className="h-auto gap-1.5 p-0 text-sm"
                    >
                      <Link href={hedef ?? "/"}>
                        <ExternalLink
                          className="h-3.5 w-3.5"
                          strokeWidth={1.75}
                          aria-hidden
                        />
                        Aç
                      </Link>
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>
      ) : (
        <div className="rounded-md border border-core-border bg-core-surface p-8 text-center">
          <Building2
            className="mx-auto mb-3 h-10 w-10 text-core-muted"
            strokeWidth={1.5}
            aria-hidden
          />
          <p className="text-sm font-medium text-core-fg">
            Henüz erişilebilir modül yok
          </p>
          <p className="mt-1 text-xs text-core-muted">
            Platform yöneticinizle iletişime geçerek modül erişimi talep edin.
          </p>
          {isTenantAdmin && (
            <Button asChild variant="ghost" size="sm" className="mt-4">
              <Link href="/kullanicilar">
                <Users className="h-4 w-4" />
                Kullanıcıları Yönet
              </Link>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

// ── Apex / Panel Yönlendirme ──────────────────────────────────────────────────

export default function PanelPage() {
  const [hostKind, setHostKind] = useState<
    "panel" | "guest" | "apex" | null
  >(null);

  useEffect(() => {
    const resolved = resolveHost(window.location.hostname);
    setHostKind(resolved.kind);
  }, []);

  // Host belirlenene kadar bekle (hydration flash önlemi)
  if (hostKind === null) return null;

  // Apex host → Landing bileşenini göster
  if (hostKind === "apex") return <SafeLanding />;

  // Panel host → Firma genel bakışı
  return <FirmaGenelBakisContent />;
}
