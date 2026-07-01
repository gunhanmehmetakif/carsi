'use client';

/**
 * /admin/ayarlar/baglantilar — Operasyonel uyarı kanalları (FRONTEND.md §6.B.12).
 * Telegram (bot token + chat id + test) + Uyarı e-postası (adres + aç/kapa).
 * Not: Telegram = operasyonel uyarı kanalı (2FA değil).
 * ayarlarApi.getBaglantilar / updateBaglantilar + POST /ayarlar/baglantilar/test.
 */

import * as React from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Send, Mail, CheckCircle2, XCircle } from 'lucide-react';
import { PageHeader } from '@/components/core/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Spinner } from '@/components/ui/spinner';
import { Skeleton } from '@/components/ui/skeleton';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
} from '@/components/ui/card';
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
  FormDescription,
} from '@/components/ui/form';
import { ayarlarApi } from '@/lib/api/endpoints';
import { apiFetch } from '@/lib/api/client';
import { queryKeys } from '@/lib/query/keys';
import type { BaglantilarDto } from '@kodbox/shared-types';

// ── Şemalar ───────────────────────────────────────────────────────────────────

const telegramSchema = z.object({
  aktif: z.boolean(),
  botToken: z.string().optional(),
  chatId: z.string().optional(),
});

type TelegramForm = z.infer<typeof telegramSchema>;

const epostaSchema = z.object({
  aktif: z.boolean(),
  adres: z
    .string()
    .optional()
    .refine(
      (v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
      'Geçerli bir e-posta adresi girin',
    ),
});

type EpostaForm = z.infer<typeof epostaSchema>;

// ── Test sonucu tipi ──────────────────────────────────────────────────────────

interface TestSonucu {
  basarili: boolean;
  mesaj: string;
}

// ── Ana bileşen ───────────────────────────────────────────────────────────────

export default function AdminAyarlarBaglantilarPage() {
  const qc = useQueryClient();

  const {
    data: baglantilar,
    isLoading,
    isError,
    refetch,
  } = useQuery<BaglantilarDto>({
    queryKey: queryKeys.ayarlar.baglantilar(),
    queryFn: () => ayarlarApi.getBaglantilar(),
  });

  // ── Formlar ────────────────────────────────────────────────────────────

  const telegramForm = useForm<TelegramForm>({
    resolver: zodResolver(telegramSchema),
    defaultValues: { aktif: false, botToken: '', chatId: '' },
  });

  const epostaForm = useForm<EpostaForm>({
    resolver: zodResolver(epostaSchema),
    defaultValues: { aktif: false, adres: '' },
  });

  // Veriler yüklendiğinde formları doldur
  React.useEffect(() => {
    if (!baglantilar) return;
    telegramForm.reset({
      aktif: baglantilar.telegram.aktif,
      botToken: '',  // Maskelendi — değişmeyecekse boş bırak
      chatId: baglantilar.telegram.chatId ?? '',
    });
    epostaForm.reset({
      aktif: baglantilar.uyariEpostasi.aktif,
      adres: baglantilar.uyariEpostasi.adres ?? '',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baglantilar]);

  // ── Test sonuçları ─────────────────────────────────────────────────────

  const [telegramTest, setTelegramTest] = React.useState<TestSonucu | null>(null);
  const [telegramTestPending, setTelegramTestPending] = React.useState(false);
  const [epostaTest, setEpostaTest] = React.useState<TestSonucu | null>(null);
  const [epostaTestPending, setEpostaTestPending] = React.useState(false);

  async function telegramTestGonder() {
    setTelegramTestPending(true);
    setTelegramTest(null);
    try {
      await apiFetch('/ayarlar/baglantilar/test', {
        method: 'POST',
        body: { kanal: 'telegram' },
      });
      setTelegramTest({ basarili: true, mesaj: 'Test mesajı başarıyla gönderildi.' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gönderilemedi';
      setTelegramTest({ basarili: false, mesaj: msg });
    } finally {
      setTelegramTestPending(false);
    }
  }

  async function epostaTestGonder() {
    setEpostaTestPending(true);
    setEpostaTest(null);
    try {
      await apiFetch('/ayarlar/baglantilar/test', {
        method: 'POST',
        body: { kanal: 'eposta' },
      });
      setEpostaTest({ basarili: true, mesaj: 'Test e-postası başarıyla gönderildi.' });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gönderilemedi';
      setEpostaTest({ basarili: false, mesaj: msg });
    } finally {
      setEpostaTestPending(false);
    }
  }

  // ── Kaydet mutasyonları ────────────────────────────────────────────────

  const { mutate: kaydetTelegram, isPending: telegramKaydediyor } = useMutation({
    mutationFn: (d: TelegramForm) =>
      ayarlarApi.updateBaglantilar({
        telegram: {
          aktif: d.aktif,
          ...(d.botToken?.trim() ? { botToken: d.botToken.trim() } : {}),
          ...(d.chatId?.trim() ? { chatId: d.chatId.trim() } : {}),
        },
      }),
    onSuccess: () => {
      toast.success('Telegram ayarları kaydedildi');
      qc.invalidateQueries({ queryKey: queryKeys.ayarlar.baglantilar() });
    },
    onError: (err: Error) => {
      toast.error('Kaydedilemedi', { description: err.message, duration: Infinity });
    },
  });

  const { mutate: kaydetEposta, isPending: epostaKaydediyor } = useMutation({
    mutationFn: (d: EpostaForm) =>
      ayarlarApi.updateBaglantilar({
        uyariEpostasi: {
          aktif: d.aktif,
          ...(d.adres?.trim() ? { adres: d.adres.trim() } : {}),
        },
      }),
    onSuccess: () => {
      toast.success('E-posta uyarı ayarları kaydedildi');
      qc.invalidateQueries({ queryKey: queryKeys.ayarlar.baglantilar() });
    },
    onError: (err: Error) => {
      toast.error('Kaydedilemedi', { description: err.message, duration: Infinity });
    },
  });

  if (isError) {
    return (
      <div className="max-w-2xl space-y-6">
        <PageHeader
          baslik="Bağlantılar"
          aciklama="Operasyonel uyarı kanalları — sistem sorunlarında bildirim alın."
        />
        <div className="rounded-md border border-core-border bg-core-surface p-8 text-center">
          <p className="text-sm text-core-muted">Bağlantı ayarları yüklenirken hata oluştu.</p>
          <Button variant="ghost" size="sm" className="mt-3" onClick={() => refetch()}>
            Tekrar dene
          </Button>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="max-w-2xl space-y-6">
        <PageHeader baslik="Bağlantılar" />
        <Skeleton className="h-52 rounded-md" />
        <Skeleton className="h-44 rounded-md" />
      </div>
    );
  }

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader
        baslik="Bağlantılar"
        aciklama="Operasyonel uyarı kanalları — sistem sorunlarında bildirim alın."
      />

      {/* ── Telegram ──────────────────────────────────────────────────────── */}
      <Form {...telegramForm}>
        <form onSubmit={telegramForm.handleSubmit((d) => kaydetTelegram(d))}>
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Send className="h-5 w-5 text-core-muted" />
                  <CardTitle className="text-base">Telegram</CardTitle>
                </div>
                <FormField
                  control={telegramForm.control}
                  name="aktif"
                  render={({ field }) => (
                    <div className="flex items-center gap-2">
                      <Label
                        htmlFor="telegram-aktif"
                        className="text-sm text-core-muted"
                      >
                        {field.value ? 'Açık' : 'Kapalı'}
                      </Label>
                      <Switch
                        id="telegram-aktif"
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </div>
                  )}
                />
              </div>
              <CardDescription>
                Sistem uyarıları belirtilen Telegram grubuna/kanalına iletilir.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <FormField
                control={telegramForm.control}
                name="botToken"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Bot Token</FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        placeholder={
                          baglantilar?.telegram.botTokenMaskeli
                            ? '••••••••••••••• (mevcut token)'
                            : 'Bot token girin'
                        }
                        autoComplete="off"
                        {...field}
                      />
                    </FormControl>
                    <FormDescription>
                      Değiştirmek istemiyorsanız boş bırakın.
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={telegramForm.control}
                name="chatId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Chat ID</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="örn: -1001234567890"
                        autoComplete="off"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={telegramTestGonder}
                  disabled={telegramTestPending || !baglantilar?.telegram.aktif}
                >
                  {telegramTestPending ? (
                    <Spinner className="mr-1.5 h-4 w-4" />
                  ) : (
                    <Send className="mr-1.5 h-4 w-4" />
                  )}
                  Test Mesajı Gönder
                </Button>

                {telegramTest && (
                  <span
                    className={`flex items-center gap-1.5 text-sm ${
                      telegramTest.basarili ? 'text-core-success' : 'text-core-danger'
                    }`}
                  >
                    {telegramTest.basarili ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <XCircle className="h-4 w-4" />
                    )}
                    {telegramTest.mesaj}
                  </span>
                )}
              </div>
            </CardContent>

            <CardFooter className="justify-end border-t border-core-border pt-4">
              <Button type="submit" size="sm" disabled={telegramKaydediyor}>
                {telegramKaydediyor ? (
                  <>
                    <Spinner className="h-4 w-4" />
                    Kaydediliyor…
                  </>
                ) : (
                  'Kaydet'
                )}
              </Button>
            </CardFooter>
          </Card>
        </form>
      </Form>

      {/* ── Uyarı E-postası ────────────────────────────────────────────────── */}
      <Form {...epostaForm}>
        <form onSubmit={epostaForm.handleSubmit((d) => kaydetEposta(d))}>
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Mail className="h-5 w-5 text-core-muted" />
                  <CardTitle className="text-base">Uyarı E-postası</CardTitle>
                </div>
                <FormField
                  control={epostaForm.control}
                  name="aktif"
                  render={({ field }) => (
                    <div className="flex items-center gap-2">
                      <Label
                        htmlFor="eposta-aktif"
                        className="text-sm text-core-muted"
                      >
                        {field.value ? 'Açık' : 'Kapalı'}
                      </Label>
                      <Switch
                        id="eposta-aktif"
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </div>
                  )}
                />
              </div>
              <CardDescription>
                Kritik sistem uyarıları belirtilen e-posta adresine gönderilir.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <FormField
                control={epostaForm.control}
                name="adres"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>E-posta Adresi</FormLabel>
                    <FormControl>
                      <Input
                        type="email"
                        placeholder="uyari@sirket.com"
                        autoComplete="email"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={epostaTestGonder}
                  disabled={epostaTestPending || !baglantilar?.uyariEpostasi.aktif}
                >
                  {epostaTestPending ? (
                    <Spinner className="mr-1.5 h-4 w-4" />
                  ) : (
                    <Mail className="mr-1.5 h-4 w-4" />
                  )}
                  Test E-postası Gönder
                </Button>

                {epostaTest && (
                  <span
                    className={`flex items-center gap-1.5 text-sm ${
                      epostaTest.basarili ? 'text-core-success' : 'text-core-danger'
                    }`}
                  >
                    {epostaTest.basarili ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <XCircle className="h-4 w-4" />
                    )}
                    {epostaTest.mesaj}
                  </span>
                )}
              </div>
            </CardContent>

            <CardFooter className="justify-end border-t border-core-border pt-4">
              <Button type="submit" size="sm" disabled={epostaKaydediyor}>
                {epostaKaydediyor ? (
                  <>
                    <Spinner className="h-4 w-4" />
                    Kaydediliyor…
                  </>
                ) : (
                  'Kaydet'
                )}
              </Button>
            </CardFooter>
          </Card>
        </form>
      </Form>
    </div>
  );
}
