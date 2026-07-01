'use client';

/**
 * DataTable — headless tablo bileşeni (DESIGN.md §8.3, FRONTEND.md §4.6).
 * Sıralama, sayfalama, loading skeleton, empty-state destekler.
 * @tanstack/react-table gerektirmez; tip-güvenli kendi column tanımıyla çalışır.
 */
import * as React from 'react';
import {
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  ChevronLeft,
  ChevronRight,
  type LucideIcon,
} from 'lucide-react';
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// ── Column Definition ────────────────────────────────────────────────────────

export interface ColumnDef<T> {
  /** Kolon anahtar (veri erişimi için ya da sıralama). */
  key: string;
  /** Başlık metni. */
  header: string;
  /** Hücre render — sağlanmazsa row[key] kullanılır. */
  cell?: (row: T) => React.ReactNode;
  /** Sıralanabilir. */
  sortable?: boolean;
  /** Sayısal hizalama + mono font. */
  numeric?: boolean;
  /** Ek CSS sınıfı (head ve cell için). */
  className?: string;
}

export type SortDir = 'asc' | 'desc';

export interface SortState {
  key: string;
  dir: SortDir;
}

// ── Props ────────────────────────────────────────────────────────────────────

export interface DataTableProps<T> {
  columns: ColumnDef<T>[];
  data: T[];
  /** Veri yükleniyor — iskelet satır gösterilir. */
  loading?: boolean;
  /** İskelet satır sayısı (default 5). */
  loadingRows?: number;
  /** Boş veri başlığı. */
  emptyTitle?: string;
  /** Boş veri açıklaması. */
  emptyDescription?: string;
  /** Boş durum aksiyonu (CTA). */
  emptyAksiyon?: React.ReactNode;
  /** Boş durum ikonu (DESIGN §8.10 — ikon+başlık+CTA). */
  emptyIkon?: LucideIcon;
  /** Toplam kayıt sayısı (sayfalama). */
  totalCount?: number;
  /** Sayfa başı kayıt (default 20). */
  pageSize?: number;
  /** Geçerli sayfa (1-tabanlı). */
  page?: number;
  /** Sayfa değişimi. */
  onPageChange?: (page: number) => void;
  /** Sıralama durumu. */
  sort?: SortState;
  /** Sıralama değişimi. */
  onSortChange?: (sort: SortState) => void;
  /** Satır anahtar üretici (default: index). */
  getRowKey?: (row: T, index: number) => string;
  className?: string;
}

// ── Bileşen ──────────────────────────────────────────────────────────────────

export function DataTable<T extends object>({
  columns,
  data,
  loading = false,
  loadingRows = 5,
  emptyTitle = 'Kayıt bulunamadı',
  emptyDescription,
  emptyAksiyon,
  emptyIkon,
  totalCount,
  pageSize = 20,
  page = 1,
  onPageChange,
  sort,
  onSortChange,
  getRowKey,
  className,
}: DataTableProps<T>) {
  const totalPages = totalCount != null ? Math.ceil(totalCount / pageSize) : undefined;

  function handleSort(col: ColumnDef<T>) {
    if (!col.sortable || !onSortChange) return;
    if (sort?.key === col.key) {
      onSortChange({ key: col.key, dir: sort.dir === 'asc' ? 'desc' : 'asc' });
    } else {
      onSortChange({ key: col.key, dir: 'asc' });
    }
  }

  function SortIcon({ colKey }: { colKey: string }) {
    if (!sort || sort.key !== colKey)
      return <ChevronsUpDown className="ml-1 inline h-3 w-3 opacity-40" />;
    return sort.dir === 'asc' ? (
      <ChevronUp className="ml-1 inline h-3 w-3 text-core-accent" />
    ) : (
      <ChevronDown className="ml-1 inline h-3 w-3 text-core-accent" />
    );
  }

  const isEmpty = !loading && data.length === 0;

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((col) => (
              <TableHead
                key={col.key}
                className={cn(
                  col.sortable && 'cursor-pointer select-none',
                  col.numeric && 'text-right',
                  col.className,
                )}
                onClick={() => handleSort(col)}
              >
                {col.header}
                {col.sortable && <SortIcon colKey={col.key} />}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {loading
            ? Array.from({ length: loadingRows }, (_, i) => (
                <TableRow key={`skel-${i}`}>
                  {columns.map((col) => (
                    <TableCell key={col.key} className={col.className}>
                      <Skeleton
                        className={cn('h-4 rounded-sm', col.numeric ? 'ml-auto w-12' : 'w-3/4')}
                      />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            : isEmpty
              ? null // boş durum aşağıda
              : data.map((row, i) => (
                  <TableRow key={getRowKey ? getRowKey(row, i) : String(i)}>
                    {columns.map((col) => (
                      <TableCell
                        key={col.key}
                        className={col.className}
                        {...(col.numeric ? { 'data-numeric': '' } : {})}
                      >
                        {col.cell
                          ? col.cell(row)
                          : ((row as Record<string, unknown>)[col.key] as React.ReactNode) ?? '—'}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
        </TableBody>
      </Table>

      {/* Boş durum — tablo dışında (DESIGN §8.10) */}
      {isEmpty && (
        <EmptyState
          ikon={emptyIkon}
          baslik={emptyTitle}
          aciklama={emptyDescription}
          aksiyon={emptyAksiyon}
          className="py-12"
        />
      )}

      {/* Sayfalama */}
      {!loading && !isEmpty && totalPages != null && totalPages > 1 && (
        <div className="flex items-center justify-between px-1 text-sm text-core-muted">
          <span>
            {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, totalCount ?? 0)} /{' '}
            {totalCount} kayıt
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onPageChange?.(page - 1)}
              disabled={page <= 1}
              aria-label="Önceki sayfa"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="px-2 font-mono text-xs tabular-nums">
              {page} / {totalPages}
            </span>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onPageChange?.(page + 1)}
              disabled={page >= totalPages}
              aria-label="Sonraki sayfa"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
