'use client';

/**
 * /admin/ayarlar/e-posta-sablonlari — E-posta şablon listesi (FRONTEND.md §6.B.13).
 * Şablon anahtarı/adı · son güncelleme · [Düzenle] → /[sablonId].
 * DB'de tutulur, deploy gerektirmez.
 */

import * as React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Mail, Pencil } from 'lucide-react';
import { PageHeader } from '@/components/core/PageHeader';
import { DataTable, type ColumnDef } from '@/components/core/DataTable';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { ayarlarApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';

// ── DTO tipi (shared-types'tan sadece liste alanları) ─────────────────────────

interface SablonListeItem {
  id: string;
  anahtar: string;
  ad: string;
  updatedAt: string;
  [key: string]: unknown;
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString('tr-TR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// ── Bilinen şablon anahtarlarına Türkçe açıklama ─────────────────────────────

const SABLON_ACIKLAMALARI: Record<string, string> = {
  sifre_sifirlama: 'Şifre sıfırlama talebi e-postası',
  yeni_cihaz: 'Yeni cihaz/oturum bildirimi',
  davet: 'Kullanıcı davet / kurulum e-postası',
};

export default function AdminEpostaSablonlarPage() {
  const {
    data: sablonlar,
    isLoading,
    isError,
    refetch,
  } = useQuery<SablonListeItem[]>({
    queryKey: queryKeys.ayarlar.epostaSablonlari(),
    queryFn: () =>
      ayarlarApi.getEpostaSablonlari() as Promise<SablonListeItem[]>,
  });

  const liste: SablonListeItem[] = Array.isArray(sablonlar) ? sablonlar : [];

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader
          baslik="E-posta Şablonları"
          aciklama="Sistem e-postalarının içerikleri — deploy gerektirmeden düzenlenebilir."
        />
        <div className="rounded-md border border-core-border bg-core-surface p-8 text-center">
          <p className="text-sm text-core-muted">Şablonlar yüklenirken hata oluştu.</p>
          <Button variant="ghost" size="sm" className="mt-3" onClick={() => refetch()}>
            Tekrar dene
          </Button>
        </div>
      </div>
    );
  }

  const kolonlar: ColumnDef<SablonListeItem>[] = [
    {
      key: 'ad',
      header: 'Şablon',
      cell: (row) => (
        <div className="flex items-start gap-2">
          <Mail className="mt-0.5 h-4 w-4 shrink-0 text-core-muted" />
          <div>
            <p className="font-medium text-core-fg">{row.ad}</p>
            {SABLON_ACIKLAMALARI[row.anahtar] && (
              <p className="text-xs text-core-muted">
                {SABLON_ACIKLAMALARI[row.anahtar]}
              </p>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'anahtar',
      header: 'Anahtar',
      cell: (row) => (
        <Badge variant="pasif">
          <code className="font-mono text-[11px]">{row.anahtar}</code>
        </Badge>
      ),
    },
    {
      key: 'updatedAt',
      header: 'Son Güncelleme',
      sortable: true,
      cell: (row) => (
        <span className="font-mono text-xs tabular-nums text-core-muted whitespace-nowrap">
          {formatDate(row.updatedAt)}
        </span>
      ),
    },
    {
      key: '_aksiyon',
      header: '',
      cell: (row) => (
        <Link
          href={`/admin/ayarlar/e-posta-sablonlari/${row.id}`}
          className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}
        >
          <Pencil className="mr-1.5 h-4 w-4" />
          Düzenle
        </Link>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="E-posta Şablonları"
        aciklama="Sistem e-postalarının içerikleri — deploy gerektirmeden düzenlenebilir."
      />

      <div className="overflow-x-auto rounded-md border border-core-border">
        <DataTable<SablonListeItem>
          columns={kolonlar}
          data={liste}
          loading={isLoading}
          loadingRows={4}
          emptyTitle="Şablon bulunamadı"
          emptyDescription="E-posta şablonları sistem başlangıcında otomatik oluşturulur."
          emptyIkon={Mail}
          getRowKey={(row) => row.id}
        />
      </div>
    </div>
  );
}
