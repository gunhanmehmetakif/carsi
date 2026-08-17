'use client';

/**
 * /admin/api-dokumanlari/[modulId] — Bir modülün tam API dökümanı.
 *
 * Modülün ilan ettiği HER dış API (`firmaModulApiler` — §1.19) AYRI bir bölüm
 * olarak render edilir: örn. randevu → "Public Randevu API" (web-formu) + "n8n
 * Otomasyon API" (sunucu-sunucu). Her bölümün kendi kimlik-doğrulama özeti, uç
 * listesi ve "Markdown indir" düğmesi vardır — yüzeyler karışmaz.
 */
import { useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, BookText } from 'lucide-react';

import { PageHeader } from '@/components/core/PageHeader';
import { EmptyState } from '@/components/ui/empty-state';
import { moduleManifests } from '@/lib/manifests';
import { GenelBilgiler, ApiBolumu, useApiSpec } from '@/components/api-docs';
import { uclariCikar, apiUcleriFiltrele, markdownUret, dosyaIndir } from '@/components/api-docs/helpers';

export default function AdminModulApiDokumanPage() {
  const params = useParams<{ modulId: string }>();
  const modulId = params?.modulId ?? '';
  const { spec, durum } = useApiSpec();

  const modul = moduleManifests.find((m) => m.id === modulId && (m.firmaModulApiler?.length ?? 0) > 0);

  const tumUcler = useMemo(() => uclariCikar(spec), [spec]);

  if (!modul) {
    return (
      <div className="space-y-6">
        <Link href="/admin/api-dokumanlari" className="inline-flex items-center gap-1.5 text-sm text-core-muted hover:text-core-fg">
          <ArrowLeft className="h-4 w-4" /> Modüller
        </Link>
        <EmptyState ikon={BookText} baslik="Modül bulunamadı" aciklama="Bu modül dış API ilan etmiyor ya da mevcut değil." className="py-16" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Link href="/admin/api-dokumanlari" className="inline-flex items-center gap-1.5 text-sm text-core-muted hover:text-core-fg">
        <ArrowLeft className="h-4 w-4" /> Modüller
      </Link>

      <PageHeader
        baslik={`${modul.ad} — API Dokümanı`}
        aciklama="Entegratöre açık uçlar, yüzey yüzey ayrı: firma web sitesi formu (public) ve sunucu-sunucu otomasyon (n8n/WhatsApp). İç panel API'si yer almaz."
      />

      <GenelBilgiler />

      {(modul.firmaModulApiler ?? []).map((api) => {
        const ucler = apiUcleriFiltrele(tumUcler, modul.id, api.id);
        return (
          <ApiBolumu
            key={api.id}
            api={api}
            ucler={ucler}
            durum={durum}
            onIndir={() =>
              spec &&
              dosyaIndir(
                markdownUret(spec, ucler, `${modul.ad} — ${api.ad}`, api.id),
                `kodbox-${modul.id}-${api.id}-api.md`,
                'text/markdown;charset=utf-8',
              )
            }
          />
        );
      })}
    </div>
  );
}
