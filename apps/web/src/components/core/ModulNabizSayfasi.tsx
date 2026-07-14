'use client';

/**
 * ModulNabizSayfasi — her modülün ANA SAYFASI (hub) — MODULE-STANDARD.md §1.18.
 *
 * Modülün nabzı (stat kartları, tek istekte) + alt sayfalarına açılan kısayollar.
 * Navigasyon iki yönlüdür: kullanıcı modüle sidebar'dan da bu sayfadan da girer.
 *
 * JENERİKTİR — modül başına sayfa iskeleti yazılmaz. Her modülün route dosyası
 * (`app/(panel)/<route>/page.tsx`) yalnız bunu `modulId` ile render eder:
 *
 *   export default function QrMenuPage() {
 *     return <ModulNabizSayfasi modulId="qr" />;
 *   }
 *
 * Veri: GET /firma/moduller/:id/nabiz (RLS'li, tek istek — `ModulNabizProvider`).
 * Kısayollar: manifest'in `sidebar.sayfalar` listesinden türetilir; böylece
 * capability filtresi (§1.4 üç katmanlı gizleme) bedavaya gelir ve backend'in
 * panel route'larını bilmesi gerekmez.
 */

import Link from 'next/link';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PackageOpen } from 'lucide-react';
import { PageHeader } from '@/components/core/PageHeader';
import { StatCard } from '@/components/core/StatCard';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { firmaApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useRealtimeMany } from '@/lib/realtime';
import { moduleManifests } from '@/lib/manifests';
import { ikonuCoz } from '@/lib/icon-map';
import { useAbility } from '@/lib/ability';

export interface ModulNabizSayfasiProps {
  /** Manifest id — örn. "qr", "musteri_bulma". */
  modulId: string;
}

export function ModulNabizSayfasi({ modulId }: ModulNabizSayfasiProps) {
  const queryClient = useQueryClient();
  const ability = useAbility();

  const manifest = moduleManifests.find((m) => m.id === modulId);
  const nabizKey = queryKeys.firmaModulNabiz(modulId);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: nabizKey,
    queryFn: () => firmaApi.modulNabiz(modulId),
  });

  // Modülün ilan ettiği HERHANGİ bir realtime olayı nabzı tazeler — modüle özel
  // olay adı burada hardcode edilmez (jenerik kalması için manifest'ten okunur).
  useRealtimeMany(manifest?.realtimeEventler ?? [], () => {
    void queryClient.invalidateQueries({ queryKey: nabizKey });
  });

  // Kart bazlı ince gizleme (§1.4): yetkisiz kart DOM'a hiç basılmaz. Dondurulmuş
  // modülde yazma-cap'li kart/kısayol da düşer (ability.gorunur) — sunucunun 403'üyle tutarlı.
  const gorunurIstatistikler = (data?.istatistikler ?? []).filter((ist) => {
    const cap = ist.capability ?? ist.icOzellik;
    return cap ? ability.gorunur(cap) : true;
  });

  const gorunurKisayollar = (manifest?.sidebar.sayfalar ?? []).filter((sayfa) => {
    const cap = sayfa.capability ?? sayfa.icOzellik;
    return cap ? ability.gorunur(cap) : true;
  });

  const baslik = manifest?.ad ?? 'Modül';

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader baslik={baslik} />
        <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
          <p className="text-sm text-core-danger">
            Modül özeti yüklenirken bir hata oluştu.
          </p>
          <Button
            variant="ghost"
            size="sm"
            className="mt-2"
            onClick={() => void refetch()}
          >
            Tekrar dene
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader baslik={baslik} aciklama={manifest?.aciklama} />

      {/* Nabız — stat kartları */}
      {isLoading ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-24 rounded-md" />
          ))}
        </div>
      ) : gorunurIstatistikler.length > 0 ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {gorunurIstatistikler.map((ist) => (
            <StatCard
              key={ist.etiket}
              etiket={ist.etiket}
              deger={ist.deger}
              ikon={ist.ikon ? ikonuCoz(ist.ikon) : undefined}
              sinyal={ist.sinyal}
            />
          ))}
        </div>
      ) : (
        // Nabız sağlayıcısı olmayan modül — hata değil (§1.18).
        <EmptyState
          ikon={PackageOpen}
          baslik="Bu modül henüz özet sağlamıyor"
          aciklama="Aşağıdaki kısayollardan modülün sayfalarına geçebilirsiniz."
        />
      )}

      {/* Kısayollar — modülün alt sayfalarına kapı */}
      {gorunurKisayollar.length > 0 && (
        <section>
          <h2 className="mb-3 font-display text-base font-semibold text-core-fg">
            Kısayollar
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {gorunurKisayollar.map((sayfa) => {
              // Sayfa kendi ikonunu ilan etmemişse modülün ikonuna düş.
              const Ikon = ikonuCoz(sayfa.ikon ?? manifest?.ikon);
              return (
                <Link
                  key={sayfa.yol}
                  href={sayfa.yol}
                  className="flex flex-col gap-2 rounded-md border border-core-border bg-core-surface p-4 transition-colors hover:bg-core-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40"
                >
                  <Ikon className="h-5 w-5 text-core-accent" strokeWidth={1.75} />
                  <p className="text-sm font-medium text-core-fg">{sayfa.ad}</p>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Son hareketler (modül sağlıyorsa) */}
      {data?.sonHareketler && data.sonHareketler.length > 0 && (
        <section>
          <h2 className="mb-3 font-display text-base font-semibold text-core-fg">
            Son Hareketler
          </h2>
          <ul className="divide-y divide-core-border rounded-md border border-core-border bg-core-surface">
            {data.sonHareketler.map((h) => {
              const icerik = (
                <>
                  <div className="flex items-baseline justify-between gap-4">
                    <p className="text-sm font-medium text-core-fg">{h.baslik}</p>
                    <time
                      dateTime={h.zaman}
                      className="shrink-0 font-mono text-xs text-core-muted"
                    >
                      {new Date(h.zaman).toLocaleString('tr-TR')}
                    </time>
                  </div>
                  {h.aciklama && (
                    <p className="mt-0.5 text-xs text-core-muted">{h.aciklama}</p>
                  )}
                </>
              );

              return (
                <li key={`${h.zaman}-${h.baslik}`}>
                  {/* Modül bir yol verdiyse satır tıklanabilir; vermediyse düz metin. */}
                  {h.yol ? (
                    <Link
                      href={h.yol}
                      className="block p-4 transition-colors hover:bg-core-surface-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-core-accent/40"
                    >
                      {icerik}
                    </Link>
                  ) : (
                    <div className="p-4">{icerik}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
