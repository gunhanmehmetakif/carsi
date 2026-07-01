'use client';

/**
 * /admin/firmalar — Platform: Firmalar listesi (FRONTEND.md §6.B.2).
 * DataTable: Logo+Ad · Slug · Durum badge · Kullanıcı n/limit · Modül sayısı · Oluşturma · ⋯
 * Arama + durum filtresi; [+ Yeni firma] (ability kapısı); empty-state.
 */

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, Plus, Search, MoreHorizontal } from 'lucide-react';
import { toast } from 'sonner';

import { PageHeader } from '@/components/core/PageHeader';
import { DataTable, type ColumnDef } from '@/components/core/DataTable';
import { TwoFADialog } from '@/components/core/TwoFADialog';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Skeleton } from '@/components/ui/skeleton';

import { firmalarApi, meApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAbility } from '@/lib/ability';

// ── Tip (shared-types'tan türetilmiş gerçek şekil) ────────────────────────────

interface FirmaOzet {
  id: string;
  ad: string;
  slug: string;
  logoUrl?: string | null;
  durum: 'aktif' | 'donduruldu' | 'pasif';
  kullaniciSayisi: number;
  kullaniciLimiti: number;
  modulSayisi: number;
  olusturmaZamani: string;
}

// Basit tarih biçimlendirici
function tarihBicimle(iso: string): string {
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function durumBadge(durum: FirmaOzet['durum']) {
  switch (durum) {
    case 'aktif':
      return (
        <Badge variant="aktif" dot>
          Aktif
        </Badge>
      );
    case 'donduruldu':
      return (
        <Badge variant="donduruldu" dot>
          Donduruldu
        </Badge>
      );
    default:
      return (
        <Badge variant="pasif" dot>
          Pasif
        </Badge>
      );
  }
}

// ── Sayfa ────────────────────────────────────────────────────────────────────

export default function FirmalarPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const ability = useAbility();

  const [arama, setArama] = React.useState('');
  const [durumFiltre, setDurumFiltre] = React.useState<string>('tumu');

  // Silinecek firma
  const [silDialog, setSilDialog] = React.useState<FirmaOzet | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.firmalar(),
    queryFn: () => firmalarApi.liste(),
  });

  // Yıkıcı işlem (firma sil) için 2FA ön-koşulu — kendi hesabında 2FA kurulu değilse
  // TwoFADialog hiç açılmaz; "Önce 2FA kurun" uyarısı + güvenlik ayarları linki gösterilir.
  const { data: me } = useQuery({
    queryKey: queryKeys.me(),
    queryFn: () => meApi.get(),
  });

  function twoFaGerekliUyar() {
    toast.error('Önce 2FA kurun', {
      description:
        'Bu yıkıcı işlem için hesabınızda iki adımlı doğrulama etkin olmalı.',
      duration: Infinity,
      action: {
        label: 'Güvenlik ayarları',
        onClick: () => router.push('/admin/ayarlar/guvenlik'),
      },
    });
  }

  function silDialogAc(row: FirmaOzet) {
    if (!me?.ikiFaAktif) {
      twoFaGerekliUyar();
      return;
    }
    setSilDialog(row);
  }

  const silMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: { onayAdi: string; totpKodu: string } }) =>
      firmalarApi.sil(id, payload),
    onSuccess: () => {
      toast.success('Firma silindi', { description: '30 gün çöp kutusunda bekleyecek.' });
      qc.invalidateQueries({ queryKey: queryKeys.firmalar() });
      setSilDialog(null);
    },
    onError: (err: Error) => {
      toast.error('Firma silinemedi', { description: err.message, duration: Infinity });
    },
  });

  // Filtreleme (istemci tarafı)
  const firmalar: FirmaOzet[] = React.useMemo(() => {
    // API data.items veya data doğrudan dizi döndürebilir
    const liste: FirmaOzet[] =
      (Array.isArray(data) ? data : (data as any)?.items ?? []) as FirmaOzet[];
    return liste.filter((f) => {
      const aramaEslesti =
        !arama ||
        f.ad.toLowerCase().includes(arama.toLowerCase()) ||
        f.slug.toLowerCase().includes(arama.toLowerCase());
      const durumEslesti = durumFiltre === 'tumu' || f.durum === durumFiltre;
      return aramaEslesti && durumEslesti;
    });
  }, [data, arama, durumFiltre]);

  const kolonlar: ColumnDef<FirmaOzet>[] = [
    {
      key: 'ad',
      header: 'Firma',
      cell: (row) => (
        <div className="flex items-center gap-3 min-w-0">
          <Avatar className="h-8 w-8 shrink-0">
            {row.logoUrl ? (
              <AvatarImage src={row.logoUrl} alt={row.ad} />
            ) : null}
            <AvatarFallback className="text-xs font-medium bg-core-accent-soft text-core-accent">
              {row.ad.slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <span className="font-medium text-core-fg truncate">{row.ad}</span>
        </div>
      ),
    },
    {
      key: 'slug',
      header: 'Slug',
      cell: (row) => (
        <span className="font-mono text-sm text-core-muted">{row.slug}</span>
      ),
    },
    {
      key: 'durum',
      header: 'Durum',
      cell: (row) => durumBadge(row.durum),
    },
    {
      key: 'kullanici',
      header: 'Kullanıcı',
      numeric: true,
      cell: (row) => (
        <span className="tabular-nums">
          {row.kullaniciSayisi}/{row.kullaniciLimiti}
        </span>
      ),
    },
    {
      key: 'modulSayisi',
      header: 'Modül',
      numeric: true,
      cell: (row) => (
        <span className="tabular-nums">{row.modulSayisi}</span>
      ),
    },
    {
      key: 'olusturmaZamani',
      header: 'Oluşturma',
      cell: (row) => (
        <span className="text-sm text-core-muted tabular-nums">
          {tarihBicimle(row.olusturmaZamani)}
        </span>
      ),
    },
    {
      key: 'menu',
      header: '',
      cell: (row) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0"
              aria-label="Firma menüsü"
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onSelect={() => router.push(`/admin/firmalar/${row.id}`)}
            >
              Detay
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => router.push(`/admin/firmalar/${row.id}/moduller`)}
            >
              Modüller
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => router.push(`/admin/firmalar/${row.id}/kullanicilar`)}
            >
              Kullanıcılar
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => router.push(`/admin/firmalar/${row.id}/ayarlar`)}
            >
              Ayarlar
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-core-danger focus:text-core-danger"
              onSelect={() => silDialogAc(row)}
            >
              Firmayı sil
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ),
      className: 'w-10',
    },
  ];

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Firmalar" />
        <div className="rounded-[var(--radius-md)] border border-core-border bg-core-surface p-8 text-center">
          <p className="text-sm text-core-muted">Firmalar yüklenirken hata oluştu.</p>
          <Button variant="ghost" size="sm" className="mt-3" onClick={() => refetch()}>
            Tekrar dene
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Firmalar"
        aksiyon={
          ability.can('platform.firma.olustur') ? (
            <Button
              size="md"
              onClick={() => router.push('/admin/firmalar/yeni')}
            >
              <Plus className="mr-2 h-4 w-4" />
              Yeni firma
            </Button>
          ) : undefined
        }
      />

      {/* Filtreler */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-core-muted pointer-events-none" />
          <Input
            placeholder="Firma adı veya slug ara…"
            value={arama}
            onChange={(e) => setArama(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={durumFiltre} onValueChange={setDurumFiltre}>
          <SelectTrigger className="w-full sm:w-40">
            <SelectValue placeholder="Durum" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="tumu">Tüm durumlar</SelectItem>
            <SelectItem value="aktif">Aktif</SelectItem>
            <SelectItem value="donduruldu">Donduruldu</SelectItem>
            <SelectItem value="pasif">Pasif</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Tablo */}
      <div className="overflow-x-auto rounded-[var(--radius-md)] border border-core-border">
        <DataTable<FirmaOzet>
          columns={kolonlar}
          data={firmalar}
          loading={isLoading}
          loadingRows={6}
          emptyTitle="Henüz firma yok"
          emptyDescription="Platformda kayıtlı firma bulunamadı. İlk firmayı oluşturmak için Yeni firma butonunu kullanın."
          emptyIkon={Building2}
          emptyAksiyon={
            ability.can('platform.firma.olustur') ? (
              <Button
                size="md"
                onClick={() => router.push('/admin/firmalar/yeni')}
              >
                <Plus className="mr-2 h-4 w-4" />
                Yeni firma
              </Button>
            ) : undefined
          }
          getRowKey={(row) => row.id}
        />
      </div>

      {/* Firma silme 2FA dialogu */}
      {silDialog && (
        <TwoFADialog
          open={!!silDialog}
          onOpenChange={(o) => !o && setSilDialog(null)}
          baslik={`"${silDialog.ad}" firmasını sil`}
          aciklama="Bu işlem geri alınamaz. Firma verisi 30 gün çöp kutusunda bekleyecektir."
          onayAdi={silDialog.ad}
          onayButonu="Sil"
          islem={silMutation.isPending}
          onConfirm={async (payload) => {
            await silMutation.mutateAsync({ id: silDialog.id, payload });
          }}
        />
      )}
    </div>
  );
}
