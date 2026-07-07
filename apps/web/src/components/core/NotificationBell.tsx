'use client';

/**
 * NotificationBell — Topbar bildirim zili (DESIGN.md §8.2, FRONTEND.md §4.11).
 *
 * Okunmamış sayaç badge'i (`GET /bildirimler/okunmamis-sayisi`, Notification
 * Provider ile aynı query key — cache paylaşımı) + tıklanınca son-N bildirim
 * (dropdown, `GET /bildirimler?limit=N`) + bir öğeye tıklamak okundu işaretler
 * + ilgili deep-link'e gider + altta "Tümünü gör" → /bildirimler.
 */
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { formatDistanceToNow } from 'date-fns';
import { tr } from 'date-fns/locale';
import { Bell, Inbox } from 'lucide-react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Skeleton } from '@/components/ui/skeleton';
import { bildirimlerApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';
import { useAuthStore } from '@/lib/store';
import { onemRengi } from '@/lib/notifications/onem';
import { resolveBildirimUrl } from '@/lib/notifications/deep-link';
import type { BildirimOzetDto } from '@/lib/notifications/types';
import { cn } from '@/lib/utils';

const DROPDOWN_LIMIT = 8;

export function NotificationBell() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.currentUser);
  const [open, setOpen] = React.useState(false);

  const { data: unreadCount } = useQuery({
    queryKey: queryKeys.bildirimler.okunmamisSayisi(),
    queryFn: () => bildirimlerApi.okunmamisSayisi(),
    enabled: !!currentUser,
    staleTime: 30 * 1000,
  });

  const { data: liste, isLoading } = useQuery({
    queryKey: queryKeys.bildirimler.liste({ limit: DROPDOWN_LIMIT }),
    queryFn: async () =>
      (await bildirimlerApi.liste({ limit: DROPDOWN_LIMIT })).data,
    enabled: open && !!currentUser,
  });

  const okunduMutation = useMutation({
    mutationFn: (id: string) => bildirimlerApi.okundu(id),
    onSuccess: () => {
      queryClient.setQueryData<number>(
        queryKeys.bildirimler.okunmamisSayisi(),
        (old) => Math.max(0, (old ?? 1) - 1),
      );
      void queryClient.invalidateQueries({
        queryKey: queryKeys.bildirimler.liste(),
      });
    },
  });

  function handleItemClick(bildirim: BildirimOzetDto) {
    if (!bildirim.okunduAt) okunduMutation.mutate(bildirim.id);
    setOpen(false);
    const url = resolveBildirimUrl(bildirim);
    if (url) router.push(url);
  }

  const hasUnread = (unreadCount ?? 0) > 0;

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          aria-label="Bildirimler"
          className={cn(
            'relative rounded-sm p-1.5 text-core-muted transition-colors',
            'hover:bg-core-surface-2 hover:text-core-fg',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40',
          )}
        >
          <Bell size={18} strokeWidth={1.75} />
          {hasUnread && (
            <span
              aria-hidden
              className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-core-danger"
            />
          )}
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel className="flex items-center justify-between font-normal">
          <span className="text-sm font-semibold text-core-fg">Bildirimler</span>
          {hasUnread && (
            <span className="text-xs text-core-muted">
              {unreadCount} okunmamış
            </span>
          )}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />

        <div className="max-h-80 overflow-y-auto">
          {isLoading && (
            <div className="space-y-2 p-2">
              {Array.from({ length: 3 }, (_, i) => (
                <Skeleton key={i} className="h-12 rounded-sm" />
              ))}
            </div>
          )}

          {!isLoading && (liste ?? []).length === 0 && (
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <Inbox className="h-8 w-8 text-core-muted" strokeWidth={1.5} />
              <p className="text-sm text-core-muted">Henüz bildiriminiz yok</p>
            </div>
          )}

          {(liste ?? []).map((b) => {
            const renk = onemRengi(b.onem);
            const okunmadi = !b.okunduAt;
            return (
              <DropdownMenuItem
                key={b.id}
                className="flex flex-col items-start gap-0.5 whitespace-normal py-2"
                onClick={() => handleItemClick(b)}
              >
                <div className="flex w-full items-center gap-2">
                  <span
                    aria-hidden
                    className={cn('h-1.5 w-1.5 shrink-0 rounded-full', renk.dot)}
                  />
                  <span
                    className={cn(
                      'flex-1 truncate text-sm',
                      okunmadi ? 'font-semibold text-core-fg' : 'text-core-muted',
                    )}
                  >
                    {b.baslik}
                  </span>
                </div>
                <span className="pl-3.5 text-xs text-core-muted">
                  {formatDistanceToNow(new Date(b.createdAt), {
                    addSuffix: true,
                    locale: tr,
                  })}
                </span>
              </DropdownMenuItem>
            );
          })}
        </div>

        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => {
            setOpen(false);
            router.push('/bildirimler');
          }}
          className="justify-center font-medium text-core-accent focus:bg-core-accent-soft focus:text-core-accent"
        >
          Tümünü gör
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
