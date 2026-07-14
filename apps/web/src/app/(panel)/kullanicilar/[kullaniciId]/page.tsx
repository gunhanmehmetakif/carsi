"use client";

/**
 * /kullanicilar/[kullaniciId] — Grant atama (FRONTEND.md §6.C.3).
 * tenant_admin: firmanın entitlement'ı dahilinde capability toggle.
 * - Entitlement olmayan capability → gri/gizli (verilemez)
 * - Grant var ama entitlement kalkmış → "etkisiz" inert rozet
 */

import { use } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { ChevronLeft, AlertCircle, ShieldOff, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { kullanicilarApi } from "@/lib/api/endpoints";
import { apiFetch } from "@/lib/api/client";
import { queryKeys } from "@/lib/query/keys";
import { useAuthStore } from "@/lib/store";
import { moduleManifests } from "@/lib/manifests";
import type { KullaniciFirmaEntitlementsResponseDto } from "@kodbox/shared-types";
import { PageHeader } from "@/components/core/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

// ── Capability etiket haritası ────────────────────────────────────────────────

const CAP_ETIKET: Record<string, string> = {
  "qr.kategori.yonet": "Kategori Yönet",
  "qr.urun.olustur": "Ürün Oluştur",
  "qr.urun.duzenle": "Ürün Düzenle",
  "qr.urun.sil": "Ürün Sil",
  "qr.masa.yonet": "Masa Yönet",
  "qr.garson_cagri.yonet": "Garson Çağrı Yönet",
  "duyuru.duyuru.olustur": "Duyuru Oluştur",
  "duyuru.duyuru.duzenle": "Duyuru Düzenle",
  "duyuru.duyuru.sil": "Duyuru Sil",
};

function capEtiket(cap: string): string {
  return CAP_ETIKET[cap] ?? cap;
}

// ── Bileşen ──────────────────────────────────────────────────────────────────

export default function KullaniciGrantPage({
  params,
}: {
  params: Promise<{ kullaniciId: string }>;
}) {
  const { kullaniciId } = use(params);
  const currentUser = useAuthStore((s) => s.currentUser);
  const isTenantAdmin = currentUser?.role === "tenant_admin";
  const queryClient = useQueryClient();

  // Kullanıcı bilgisi
  const {
    data: kullanici,
    isLoading: kullaniciYukleniyor,
    isError: kullaniciHata,
  } = useQuery({
    queryKey: queryKeys.kullanici(kullaniciId),
    queryFn: () => kullanicilarApi.detay(kullaniciId),
    enabled: isTenantAdmin,
  });

  // Kullanıcı grant'ları
  const {
    data: grants,
    isLoading: grantsYukleniyor,
    isError: grantsHata,
  } = useQuery({
    queryKey: queryKeys.kullaniciGrants(kullaniciId),
    queryFn: () => kullanicilarApi.getGrants(kullaniciId),
    enabled: isTenantAdmin,
  });

  // Firmanın ham entitlement listesi (GRUP A: GET /kullanicilar/firma-entitlements).
  // ability.can() BURADA KULLANILMAZ — o oturum açan tenant_admin'in kendi
  // efektif yetkisidir, firmanın ham entitlement'ı değil (SCHEMA.md §2.4).
  const {
    data: firmaEntitlements,
    isLoading: entitlementsYukleniyor,
    isError: entitlementsHata,
  } = useQuery({
    queryKey: ["kullanicilar", "firma-entitlements"] as const,
    queryFn: () =>
      apiFetch<KullaniciFirmaEntitlementsResponseDto>(
        "/kullanicilar/firma-entitlements",
      ),
    enabled: isTenantAdmin,
  });

  // Grant güncelleme
  const { mutate: grantGuncelle } = useMutation({
    mutationFn: (capabilityKeys: string[]) =>
      kullanicilarApi.updateGrants(kullaniciId, { capabilityKeys }),
    onMutate: async (yeniKeys) => {
      await queryClient.cancelQueries({
        queryKey: queryKeys.kullaniciGrants(kullaniciId),
      });
      const onceki = queryClient.getQueryData(
        queryKeys.kullaniciGrants(kullaniciId),
      );
      queryClient.setQueryData(queryKeys.kullaniciGrants(kullaniciId), {
        capabilityKeys: yeniKeys,
      });
      return { onceki };
    },
    onError: (_err, _vars, ctx) => {
      queryClient.setQueryData(
        queryKeys.kullaniciGrants(kullaniciId),
        ctx?.onceki,
      );
      toast.error("Yetki güncellenemedi.");
    },
    onSuccess: () => {
      toast.success("Yetkiler güncellendi.");
    },
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.kullaniciGrants(kullaniciId),
      });
    },
  });

  function toggleCap(cap: string, checked: boolean) {
    const mevcutKeys = grants?.capabilityKeys ?? [];
    const yeniKeys = checked
      ? [...mevcutKeys, cap]
      : mevcutKeys.filter((k) => k !== cap);
    grantGuncelle(yeniKeys);
  }

  const yukleniyor =
    kullaniciYukleniyor || grantsYukleniyor || entitlementsYukleniyor;

  if (!isTenantAdmin) {
    return (
      <div className="rounded-md border border-core-border bg-core-surface p-6">
        <p className="text-sm text-core-muted">Bu sayfaya erişim yetkiniz yok.</p>
      </div>
    );
  }

  if (kullaniciHata || grantsHata || entitlementsHata) {
    return (
      <div className="space-y-6">
        <Button asChild variant="ghost" size="sm" className="mb-2">
          <Link href="/kullanicilar">
            <ChevronLeft className="h-4 w-4" />
            Kullanıcılar
          </Link>
        </Button>
        <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
          <p className="flex items-center gap-2 text-sm text-core-danger">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
            Kullanıcı bilgileri yüklenemedi.
          </p>
        </div>
      </div>
    );
  }

  const grantSet = new Set(grants?.capabilityKeys ?? []);
  const entitlementSet = new Set(firmaEntitlements?.capabilityKeys ?? []);

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link href="/kullanicilar">
          <ChevronLeft className="h-4 w-4" />
          Kullanıcılar
        </Link>
      </Button>

      {yukleniyor ? (
        <div className="space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-48 rounded-md" />
        </div>
      ) : kullanici?.rol === "tenant_admin" ? (
        <>
          <PageHeader
            baslik={`${kullanici?.ad ?? "Kullanıcı"} — Yetkiler`}
            aciklama="Firma admini için yetki kısıtlanamaz."
          />
          <div className="flex items-start gap-3 rounded-md border border-core-border bg-core-surface p-4">
            <ShieldCheck
              className="mt-0.5 h-5 w-5 shrink-0 text-core-accent"
              aria-hidden
            />
            <p className="text-sm text-core-fg">
              Firma admini, firmanızın sahip olduğu tüm yetkilere otomatik
              sahiptir. Bu sayfadan yetki değişikliği yapılamaz.
            </p>
          </div>
        </>
      ) : (
        <>
          <PageHeader
            baslik={`${kullanici?.ad ?? "Kullanıcı"} — Yetkiler`}
            aciklama="Firma entitlement'ı dahilinde capability toggle. Entitlement olmayan yetkiler verilemez."
          />

          <div className="space-y-4">
            {moduleManifests.map((mod) => {
              // Modülün tüm capability'lerini göster
              const modCaps = mod.capabilities;

              return (
                <Card key={mod.id}>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">{mod.ad}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {modCaps.map((cap, idx) => {
                      // Firma bu capability'e sahip mi? (ham entitlement listesi)
                      const firmaEntitlementVar = entitlementSet.has(cap);
                      // Kullanıcı bu grant'a sahip mi?
                      const grantVar = grantSet.has(cap);
                      // Grant var ama entitlement kalkmış → inert
                      const inert = grantVar && !firmaEntitlementVar;

                      return (
                        <div key={cap}>
                          {idx > 0 && <Separator className="my-2" />}
                          <div className="flex items-center justify-between gap-4">
                            <div className="flex flex-1 items-center gap-2 min-w-0">
                              <span
                                className={
                                  firmaEntitlementVar
                                    ? "text-sm text-core-fg"
                                    : "text-sm text-core-muted"
                                }
                              >
                                {capEtiket(cap)}
                              </span>
                              {inert && (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Badge
                                      variant="donduruldu"
                                      className="shrink-0 gap-1 text-[10px]"
                                    >
                                      <ShieldOff className="h-2.5 w-2.5" />
                                      Etkisiz
                                    </Badge>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    Grant verilmiş ama firmanın entitlement&apos;ı
                                    kalkmış. Entitlement geri verilince aktif
                                    olur.
                                  </TooltipContent>
                                </Tooltip>
                              )}
                            </div>

                            {firmaEntitlementVar ? (
                              <Switch
                                checked={grantVar}
                                onCheckedChange={(checked) =>
                                  toggleCap(cap, checked)
                                }
                                aria-label={`${capEtiket(cap)} yetkisini ${grantVar ? "kaldır" : "ver"}`}
                              />
                            ) : (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span>
                                    <Switch
                                      checked={false}
                                      disabled
                                      aria-label={`${capEtiket(cap)} — firmanın entitlement'ı yok`}
                                    />
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent>
                                  Firmanın bu yetki için entitlement&apos;ı yok;
                                  verilemez.
                                </TooltipContent>
                              </Tooltip>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
