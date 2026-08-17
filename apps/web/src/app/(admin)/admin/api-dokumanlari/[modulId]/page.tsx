'use client';

/**
 * /admin/api-dokumanlari/[modulId] — Bir modülün tam API dökümanı.
 *
 * Genel Bilgiler (auth zinciri, zarflar, Turnstile site key) + o modülün uçları
 * (her biri genişleyebilir: query/gövde/yanıt/hata/cURL). "Markdown indir" ile
 * tüm sözleşme tek .md olarak entegratöre teslim edilebilir.
 */
import { useMemo } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Download, BookText } from 'lucide-react';

import { PageHeader } from '@/components/core/PageHeader';
import { EmptyState } from '@/components/ui/empty-state';
import { moduleManifests } from '@/lib/manifests';
import { GenelBilgiler, ModulDokuman, useApiSpec } from '@/components/api-docs';
import { uclariCikar, modulUcleriFiltrele, markdownUret, dosyaIndir } from '@/components/api-docs/helpers';

export default function AdminModulApiDokumanPage() {
  const params = useParams<{ modulId: string }>();
  const modulId = params?.modulId ?? '';
  const { spec, durum } = useApiSpec();

  const modul = moduleManifests.find((m) => m.id === modulId && (m.firmaModulApiler?.length ?? 0) > 0);

  const modulUcleri = useMemo(() => {
    if (!modul) return [];
    return modulUcleriFiltrele(uclariCikar(spec), modul);
  }, [spec, modul]);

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

  const indirilebilir = durum === 'hazir' && spec !== null && modulUcleri.length > 0;

  return (
    <div className="space-y-6">
      <Link href="/admin/api-dokumanlari" className="inline-flex items-center gap-1.5 text-sm text-core-muted hover:text-core-fg">
        <ArrowLeft className="h-4 w-4" /> Modüller
      </Link>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <PageHeader
          baslik={`${modul.ad} — API Dokümanı`}
          aciklama="Entegratöre açık uçlar: firma web sitesi formu (public) ve sunucu-sunucu otomasyon (n8n/WhatsApp). İç panel API'si yer almaz."
        />
        <button
          type="button"
          disabled={!indirilebilir}
          onClick={() => spec && dosyaIndir(
            markdownUret(spec, modulUcleri, `${modul.ad} — Public API`),
            `kodbox-${modul.id}-api.md`,
            'text/markdown;charset=utf-8',
          )}
          className="inline-flex items-center gap-1.5 rounded-md border border-core-border bg-core-surface px-3 py-2 text-sm font-medium text-core-fg hover:bg-core-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Download className="h-4 w-4" /> Markdown indir
        </button>
      </div>

      <GenelBilgiler />
      <ModulDokuman modul={modul} ucler={modulUcleri} durum={durum} />
    </div>
  );
}
