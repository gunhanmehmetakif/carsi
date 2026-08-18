'use client';

/**
 * /admin/api-dokumanlari/[modulId] — Tek bir dış API'nin tam dökümanı.
 *
 * Route id, `apiRouteId()` ile çözülür: `randevu` → Public Randevu API,
 * `randevu-n8n` → n8n Otomasyon API. Her yüzey KENDİ sayfasında yaşar (karışmaz);
 * kendi kimlik-doğrulama özeti, uç listesi ve "Markdown indir" düğmesiyle.
 */
import { useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, BookText } from 'lucide-react';

import { PageHeader } from '@/components/core/PageHeader';
import { EmptyState } from '@/components/ui/empty-state';
import { moduleManifests } from '@/lib/manifests';
import { GenelBilgiler, ApiBolumu, useApiSpec } from '@/components/api-docs';
import { uclariCikar, apiUcleriFiltrele, apiRouteId, markdownUret, dosyaIndir } from '@/components/api-docs/helpers';

export default function AdminModulApiDokumanPage() {
  const params = useParams<{ modulId: string }>();
  const routeId = params?.modulId ?? '';
  const { spec, durum } = useApiSpec();

  // Route id → { modul, api } — örn. "randevu-n8n" = randevu modülü + n8n API'si.
  const cozum = useMemo(() => {
    for (const m of moduleManifests) {
      for (const api of m.firmaModulApiler ?? []) {
        if (apiRouteId(m.id, api.id) === routeId) return { modul: m, api };
      }
    }
    return null;
  }, [routeId]);

  const ucler = useMemo(() => {
    if (!cozum) return [];
    return apiUcleriFiltrele(uclariCikar(spec), cozum.modul.id, cozum.api.id);
  }, [spec, cozum]);

  if (!cozum) {
    return (
      <div className="space-y-6">
        <Link href="/admin/api-dokumanlari" className="inline-flex items-center gap-1.5 text-sm text-core-muted hover:text-core-fg">
          <ArrowLeft className="h-4 w-4" /> API&apos;ler
        </Link>
        <EmptyState ikon={BookText} baslik="API bulunamadı" aciklama="Bu dış API mevcut değil ya da ilan edilmemiş." className="py-16" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Link href="/admin/api-dokumanlari" className="inline-flex items-center gap-1.5 text-sm text-core-muted hover:text-core-fg">
        <ArrowLeft className="h-4 w-4" /> API&apos;ler
      </Link>

      <PageHeader
        baslik={`${cozum.api.ad} — API Dokümanı`}
        aciklama={`${cozum.modul.ad} modülü · entegratöre açık uçlar. İç panel API'si yer almaz.`}
      />

      <GenelBilgiler sunucu={!cozum.api.originDestekli} />

      <ApiBolumu
        api={cozum.api}
        ucler={ucler}
        durum={durum}
        onIndir={() =>
          spec &&
          dosyaIndir(
            markdownUret(spec, ucler, `${cozum.modul.ad} — ${cozum.api.ad}`, cozum.api.id),
            `kodbox-${routeId}-api.md`,
            'text/markdown;charset=utf-8',
          )
        }
      />
    </div>
  );
}
