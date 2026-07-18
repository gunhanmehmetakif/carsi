'use client';

/**
 * /admin/ayarlar/guvenlik — 2FA enrollment + kurtarma kodları + şifre değiştir.
 * FRONTEND.md §6.B.11.
 * Akış: meApi.twoFaEnroll → QR göster → OtpInput doğrula (twoFaVerify; yanıt
 * kurtarma kodlarını döndürür) → kodları göster → indir/kopyala.
 * Kurtarma kodlarını yenile (twoFaRecovery) ve 2FA kaldır (twoFaRemove) güncel
 * TOTP / kurtarma kodu isteyen modallarla yapılır.
 * Şifre değiştir: RHF+zod, setError ile alan hatası eşleme.
 */

import * as React from 'react';
import QRCode from 'qrcode';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import {
  ShieldCheck,
  ShieldOff,
  ShieldAlert,
  Eye,
  EyeOff,
  Copy,
  Download,
  RefreshCw,
  Check,
} from 'lucide-react';
import { PageHeader } from '@/components/core/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Spinner } from '@/components/ui/spinner';
import { OtpInput } from '@/components/ui/otp-input';
import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
} from '@/components/ui/form';
import { Separator } from '@/components/ui/separator';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { meApi } from '@/lib/api/endpoints';
import { queryKeys } from '@/lib/query/keys';

// ── Tip tanımları ─────────────────────────────────────────────────────────────

type EnrollAdim = 'baslangic' | 'qr-goster' | 'kodlar-goster';

// ── Şifre şeması ──────────────────────────────────────────────────────────────

const sifreSchema = z
  .object({
    eskiSifre: z.string().min(1, 'Mevcut şifre zorunludur'),
    yeniSifre: z
      .string()
      .min(8, 'En az 8 karakter olmalıdır')
      .regex(/[A-Z]/, 'En az bir büyük harf içermelidir')
      .regex(/[0-9]/, 'En az bir rakam içermelidir'),
    yeniSifreTekrar: z.string().min(1, 'Şifre tekrarı zorunludur'),
  })
  .refine((d) => d.yeniSifre === d.yeniSifreTekrar, {
    message: 'Şifreler eşleşmiyor',
    path: ['yeniSifreTekrar'],
  });

type SifreForm = z.infer<typeof sifreSchema>;

// ── Yardımcı: şifre input ─────────────────────────────────────────────────────

function SifreInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [goster, setGoster] = React.useState(false);
  return (
    <div className="relative">
      <Input type={goster ? 'text' : 'password'} {...props} />
      <button
        type="button"
        tabIndex={-1}
        aria-label={goster ? 'Şifreyi gizle' : 'Şifreyi göster'}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-core-muted hover:text-core-fg"
        onClick={() => setGoster((v) => !v)}
      >
        {goster ? (
          <EyeOff className="h-4 w-4" aria-hidden />
        ) : (
          <Eye className="h-4 w-4" aria-hidden />
        )}
      </button>
    </div>
  );
}

// ── Kurtarma Kodları bileşeni ─────────────────────────────────────────────────

function KurtarmaKodlari({
  kodlar,
  onKapat,
}: {
  kodlar: string[];
  onKapat?: () => void;
}) {
  const [kopyalandi, setKopyalandi] = React.useState(false);

  function kopyala() {
    navigator.clipboard.writeText(kodlar.join('\n')).then(() => {
      setKopyalandi(true);
      setTimeout(() => setKopyalandi(false), 2000);
    });
  }

  function indir() {
    const blob = new Blob([kodlar.join('\n')], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kodbox-2fa-kurtarma-kodlari.txt';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-md border border-core-warn bg-core-warn-soft p-3">
        <p className="text-sm font-medium text-core-warn">
          Bu kodları güvenli bir yere kaydedin — bir kaha gösterilmeyecek.
        </p>
        <p className="mt-0.5 text-xs text-core-muted">
          Telefonunuzu kaybederseniz bu kodlarla hesabınıza erişebilirsiniz.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {kodlar.map((kod, i) => (
          <code
            key={i}
            className="rounded-sm bg-core-surface-2 px-2 py-1.5 text-center font-mono text-sm tracking-widest text-core-fg"
          >
            {kod}
          </code>
        ))}
      </div>

      <div className="flex gap-2">
        <Button variant="secondary" size="sm" onClick={kopyala}>
          {kopyalandi ? (
            <Check className="mr-1.5 h-4 w-4 text-core-success" />
          ) : (
            <Copy className="mr-1.5 h-4 w-4" />
          )}
          {kopyalandi ? 'Kopyalandı' : 'Kopyala'}
        </Button>
        <Button variant="secondary" size="sm" onClick={indir}>
          <Download className="mr-1.5 h-4 w-4" />
          İndir
        </Button>
        {onKapat && (
          <Button variant="ghost" size="sm" onClick={onKapat} className="ml-auto">
            Tamam
          </Button>
        )}
      </div>
    </div>
  );
}

// ── TOTP onay modalı (kurtarma kodu yenileme) ─────────────────────────────────

function TotpOnayDialog({
  open,
  onOpenChange,
  baslik,
  aciklama,
  onayButonu = 'Onayla',
  onConfirm,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  baslik: string;
  aciklama?: string;
  onayButonu?: string;
  onConfirm(kod: string): Promise<void>;
}) {
  const [kod, setKod] = React.useState('');
  const [hata, setHata] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (!open) {
      setKod('');
      setHata(null);
    }
  }, [open]);

  async function handleConfirm() {
    if (kod.length !== 6 || loading) return;
    setLoading(true);
    setHata(null);
    try {
      await onConfirm(kod);
      onOpenChange(false);
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Kod doğrulanamadı');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !loading && onOpenChange(o)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{baslik}</DialogTitle>
          {aciklama && <DialogDescription>{aciklama}</DialogDescription>}
        </DialogHeader>
        <div className="flex flex-col gap-2 py-1">
          <p className="text-sm text-core-muted">
            Kimlik doğrulayıcı uygulamanızdaki 6 haneli kodu girin:
          </p>
          <OtpInput
            value={kod}
            onChange={(v) => {
              setKod(v);
              if (hata) setHata(null);
            }}
            disabled={loading}
            hasError={!!hata}
          />
          {hata && <p className="text-sm text-core-danger">{hata}</p>}
        </div>
        <DialogFooter>
          <Button
            variant="secondary"
            size="md"
            onClick={() => onOpenChange(false)}
            disabled={loading}
          >
            Vazgeç
          </Button>
          <Button
            size="md"
            onClick={handleConfirm}
            disabled={kod.length !== 6 || loading}
          >
            {loading ? 'İşleniyor…' : onayButonu}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── 2FA kaldırma modalı (TOTP veya kurtarma kodu) ─────────────────────────────

function Kaldir2FADialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  onConfirm(body: { kod?: string; kurtarmaKodu?: string }): Promise<void>;
}) {
  const [mod, setMod] = React.useState<'totp' | 'kurtarma'>('totp');
  const [kod, setKod] = React.useState('');
  const [kurtarma, setKurtarma] = React.useState('');
  const [hata, setHata] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (!open) {
      setMod('totp');
      setKod('');
      setKurtarma('');
      setHata(null);
    }
  }, [open]);

  const kurtarmaTemiz = kurtarma.trim().toUpperCase().replace(/\s+/g, '');
  const gecerli =
    mod === 'totp' ? kod.length === 6 : /^[0-9A-F]{10}$/.test(kurtarmaTemiz);

  async function handleConfirm() {
    if (!gecerli || loading) return;
    setLoading(true);
    setHata(null);
    try {
      await onConfirm(
        mod === 'totp' ? { kod } : { kurtarmaKodu: kurtarmaTemiz },
      );
      onOpenChange(false);
    } catch (e) {
      setHata(e instanceof Error ? e.message : 'Doğrulanamadı');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !loading && onOpenChange(o)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <ShieldOff className="h-5 w-5 shrink-0 text-core-danger" aria-hidden />
            <DialogTitle className="text-core-danger">
              İki Adımlı Doğrulamayı Kaldır
            </DialogTitle>
          </div>
          <DialogDescription>
            Kaldırmak için güncel doğrulama kodunuzu veya bir kurtarma kodunuzu
            girin.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3 py-1">
          {mod === 'totp' ? (
            <>
              <p className="text-sm text-core-muted">
                Authenticator uygulamanızdaki 6 haneli kod:
              </p>
              <OtpInput
                value={kod}
                onChange={(v) => {
                  setKod(v);
                  if (hata) setHata(null);
                }}
                disabled={loading}
                hasError={!!hata}
              />
            </>
          ) : (
            <>
              <p className="text-sm text-core-muted">
                Kurtarma kodunuz (10 karakter):
              </p>
              <Input
                value={kurtarma}
                onChange={(e) => {
                  setKurtarma(e.target.value);
                  if (hata) setHata(null);
                }}
                placeholder="A1B2C3D4E5"
                autoComplete="off"
                disabled={loading}
                className="font-mono uppercase tracking-widest"
              />
            </>
          )}
          {hata && <p className="text-sm text-core-danger">{hata}</p>}
          <button
            type="button"
            className="self-start text-xs text-core-muted underline hover:text-core-fg"
            onClick={() => {
              setMod((m) => (m === 'totp' ? 'kurtarma' : 'totp'));
              setHata(null);
            }}
          >
            {mod === 'totp'
              ? 'Kodunuz yok mu? Kurtarma kodu kullanın'
              : 'Authenticator kodu ile devam et'}
          </button>
        </div>
        <DialogFooter>
          <Button
            variant="secondary"
            size="md"
            onClick={() => onOpenChange(false)}
            disabled={loading}
          >
            Vazgeç
          </Button>
          <Button
            variant="destructive"
            size="md"
            onClick={handleConfirm}
            disabled={!gecerli || loading}
          >
            {loading ? 'İşleniyor…' : 'Kaldır'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Ana bileşen ───────────────────────────────────────────────────────────────

export default function AdminAyarlarGuvenlikPage() {
  const qc = useQueryClient();

  // Kullanıcı bilgisi → 2FA durumu
  const { data: me, isLoading: meYukleniyor } = useQuery({
    queryKey: queryKeys.me(),
    queryFn: () => meApi.get(),
  });

  // 2FA enrollment state machine
  const [adim, setAdim] = React.useState<EnrollAdim>('baslangic');
  const [enrollData, setEnrollData] = React.useState<{
    otpauthUri: string;
    secret: string;
  } | null>(null);
  const [otpKodu, setOtpKodu] = React.useState('');
  const [kurtarmaKodlari, setKurtarmaKodlari] = React.useState<string[] | null>(null);
  const [kurtarmaKodlariniGoster, setKurtarmaKodlariniGoster] = React.useState(false);
  const [yenileDialogAcik, setYenileDialogAcik] = React.useState(false);
  const [kaldirDialogAcik, setKaldirDialogAcik] = React.useState(false);

  // 2FA enroll mutation
  const { mutate: enrollMutation, isPending: enrollPending } = useMutation({
    mutationFn: () => meApi.twoFaEnroll(),
    onSuccess: (data) => {
      setEnrollData(data);
      setOtpKodu('');
      setAdim('qr-goster');
    },
    onError: () => {
      toast.error('2FA başlatılamadı', { duration: Infinity });
    },
  });

  // 2FA verify mutation — verify yanıtı zaten kurtarma kodlarını döndürür,
  // ayrıca /recovery çağrısı YAPILMAZ (aksi halde kod'suz 422 alınırdı).
  const { mutate: verifyMutation, isPending: verifyPending } = useMutation({
    mutationFn: (kod: string) => meApi.twoFaVerify({ kod }),
    onSuccess: (data) => {
      setKurtarmaKodlari(data.kodlar);
      setAdim('kodlar-goster');
      qc.invalidateQueries({ queryKey: queryKeys.me() });
      toast.success('2FA başarıyla etkinleştirildi');
    },
    onError: () => {
      toast.error('Kod doğrulanamadı. Lütfen tekrar deneyin.', {
        duration: Infinity,
      });
    },
  });

  // Kurtarma kodları yenile — güncel TOTP kodu ile (modal üzerinden toplanır).
  const yenileMut = useMutation({
    mutationFn: (kod: string) => meApi.twoFaRecovery({ kod }),
    onSuccess: (data) => {
      setKurtarmaKodlari(data.kodlar);
      setKurtarmaKodlariniGoster(true);
      toast.success('Kurtarma kodları yenilendi');
    },
  });

  // 2FA kaldır — güncel TOTP veya kurtarma kodu ile (modal üzerinden toplanır).
  const kaldirMut = useMutation({
    mutationFn: (body: { kod?: string; kurtarmaKodu?: string }) =>
      meApi.twoFaRemove(body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.me() });
      setAdim('baslangic');
      setEnrollData(null);
      setKurtarmaKodlari(null);
      toast.success('İki Adımlı Doğrulama kaldırıldı');
    },
  });

  // Şifre formu
  const sifreForm = useForm<SifreForm>({
    resolver: zodResolver(sifreSchema),
    defaultValues: { eskiSifre: '', yeniSifre: '', yeniSifreTekrar: '' },
  });

  const { mutate: sifreDegistir, isPending: sifrePending } = useMutation({
    mutationFn: meApi.changeSifre,
    onSuccess: () => {
      sifreForm.reset();
      toast.success('Şifre başarıyla güncellendi');
    },
    onError: (err: Error) => {
      const msg = err.message ?? '';
      if (
        msg.toLowerCase().includes('eski') ||
        msg.toLowerCase().includes('mevcut') ||
        msg.toLowerCase().includes('incorrect') ||
        msg.toLowerCase().includes('yanlis')
      ) {
        sifreForm.setError('eskiSifre', { message: 'Mevcut şifre hatalı.' });
      } else {
        toast.error('Şifre güncellenemedi', { description: msg, duration: Infinity });
      }
    },
  });

  const ikiFaAktif = me?.ikiFaAktif ?? false;

  // QR kodu CLIENT-SIDE üretilir — otpauthUri (TOTP secret içerir) asla harici
  // bir servise gönderilmez (bkz. eski chart.googleapis.com anti-pattern).
  const [qrDataUrl, setQrDataUrl] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!enrollData) {
      setQrDataUrl(null);
      return;
    }
    let iptal = false;
    QRCode.toDataURL(enrollData.otpauthUri, { width: 200, margin: 1 })
      .then((url) => {
        if (!iptal) setQrDataUrl(url);
      })
      .catch(() => {
        if (!iptal) setQrDataUrl(null);
      });
    return () => {
      iptal = true;
    };
  }, [enrollData]);

  return (
    <div className="space-y-8 max-w-2xl">
      <PageHeader
        baslik="Güvenlik"
        aciklama="İki adımlı doğrulama ve şifre yönetimi."
      />

      {/* ── 2FA Bölümü ─────────────────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {ikiFaAktif ? (
                <ShieldCheck className="h-5 w-5 text-core-success" />
              ) : (
                <ShieldOff className="h-5 w-5 text-core-muted" />
              )}
              <CardTitle className="text-base">İki Adımlı Doğrulama (2FA)</CardTitle>
            </div>
            {meYukleniyor ? null : (
              <Badge variant={ikiFaAktif ? 'aktif' : 'pasif'} dot>
                {ikiFaAktif ? 'Aktif' : 'Pasif'}
              </Badge>
            )}
          </div>
          <CardDescription>
            Kimlik doğrulayıcı uygulamasıyla (Google Authenticator, Authy vb.) hesabınızı
            koruyun. Yıkıcı işlemler 2FA kodu gerektirir.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Adım 1: Başlangıç */}
          {adim === 'baslangic' && !kurtarmaKodlariniGoster && (
            <>
              {!ikiFaAktif ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2 rounded-md border border-core-border bg-core-surface-2 p-3">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-core-warn" />
                    <p className="text-sm text-core-muted">
                      2FA henüz etkinleştirilmedi. Yıkıcı işlemler için gereklidir.
                    </p>
                  </div>
                  <Button
                    onClick={() => enrollMutation()}
                    disabled={enrollPending}
                    size="md"
                  >
                    {enrollPending ? (
                      <>
                        <Spinner className="h-4 w-4" />
                        Hazırlanıyor…
                      </>
                    ) : (
                      'Etkinleştir'
                    )}
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-core-muted">
                    2FA aktif. Yıkıcı işlemlerde kimlik doğrulayıcı uygulamanızdan 6
                    haneli kodu girmeniz istenir.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setYenileDialogAcik(true)}
                    >
                      <RefreshCw className="mr-1.5 h-4 w-4" />
                      Kurtarma Kodlarını Yenile
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => setKaldirDialogAcik(true)}
                    >
                      2FA&apos;yı Kaldır
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Kurtarma kodları yenilendi göster */}
          {adim === 'baslangic' && kurtarmaKodlariniGoster && kurtarmaKodlari && (
            <KurtarmaKodlari
              kodlar={kurtarmaKodlari}
              onKapat={() => setKurtarmaKodlariniGoster(false)}
            />
          )}

          {/* Adım 2: QR kod göster + OTP doğrula */}
          {adim === 'qr-goster' && enrollData && (
            <div className="space-y-5">
              <div>
                <p className="mb-3 text-sm text-core-muted">
                  Kimlik doğrulayıcı uygulamanızla aşağıdaki QR kodu tarayın, ardından
                  gösterilen 6 haneli kodu girin.
                </p>
                <div className="flex flex-col items-start gap-4 sm:flex-row">
                  {/* QR Kodu — client-side üretilir (data URL), harici istek YOK */}
                  {qrDataUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={qrDataUrl}
                      alt="2FA QR Kodu"
                      width={200}
                      height={200}
                      className="rounded-md border border-core-border bg-white p-2"
                    />
                  ) : (
                    <div className="flex h-[200px] w-[200px] items-center justify-center rounded-md border border-core-border bg-white">
                      <Spinner className="h-6 w-6" />
                    </div>
                  )}
                  {/* Manuel giriş */}
                  <div className="flex flex-col gap-2">
                    <p className="text-xs font-medium uppercase tracking-[0.08em] text-core-muted">
                      Manuel Kod
                    </p>
                    <code className="rounded-sm bg-core-surface-2 px-3 py-2 font-mono text-sm tracking-widest text-core-fg break-all">
                      {enrollData.secret}
                    </code>
                    <p className="text-xs text-core-muted">
                      QR kodu okutamazsanız bu kodu manuel olarak girin.
                    </p>
                  </div>
                </div>
              </div>

              <Separator />

              <div className="space-y-3">
                <p className="text-sm text-core-muted">
                  Uygulamanın gösterdiği 6 haneli kodu girin:
                </p>
                <OtpInput
                  value={otpKodu}
                  onChange={setOtpKodu}
                  disabled={verifyPending}
                />
                <div className="flex gap-2">
                  <Button
                    onClick={() => verifyMutation(otpKodu)}
                    disabled={otpKodu.length !== 6 || verifyPending}
                    size="md"
                  >
                    {verifyPending ? (
                      <>
                        <Spinner className="h-4 w-4" />
                        Doğrulanıyor…
                      </>
                    ) : (
                      'Doğrula ve Etkinleştir'
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="md"
                    onClick={() => {
                      setAdim('baslangic');
                      setEnrollData(null);
                      setOtpKodu('');
                    }}
                    disabled={verifyPending}
                  >
                    İptal
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* Adım 3: Kurtarma kodlarını göster */}
          {adim === 'kodlar-goster' && kurtarmaKodlari && (
            <div className="space-y-4">
              <div>
                <p className="mb-1 text-sm font-semibold text-core-fg">
                  2FA etkinleştirildi!
                </p>
                <p className="text-sm text-core-muted">
                  Aşağıdaki kurtarma kodlarını güvenli bir yere kaydedin.
                </p>
              </div>
              <KurtarmaKodlari
                kodlar={kurtarmaKodlari}
                onKapat={() => {
                  setAdim('baslangic');
                  setKurtarmaKodlari(null);
                }}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Şifre Değiştir ────────────────────────────────────────────────── */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Şifre Değiştir</CardTitle>
          <CardDescription>
            En az 8 karakter, bir büyük harf ve bir rakam içermelidir.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...sifreForm}>
            <form
              onSubmit={sifreForm.handleSubmit((data) =>
                sifreDegistir({
                  eskiSifre: data.eskiSifre,
                  yeniSifre: data.yeniSifre,
                }),
              )}
              className="space-y-4"
            >
              <FormField
                control={sifreForm.control}
                name="eskiSifre"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Mevcut Şifre <span className="text-core-danger">*</span>
                    </FormLabel>
                    <FormControl>
                      <SifreInput
                        placeholder="Mevcut şifreniz"
                        autoComplete="current-password"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={sifreForm.control}
                name="yeniSifre"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Yeni Şifre <span className="text-core-danger">*</span>
                    </FormLabel>
                    <FormControl>
                      <SifreInput
                        placeholder="En az 8 karakter"
                        autoComplete="new-password"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={sifreForm.control}
                name="yeniSifreTekrar"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Yeni Şifre (Tekrar) <span className="text-core-danger">*</span>
                    </FormLabel>
                    <FormControl>
                      <SifreInput
                        placeholder="Şifreyi tekrar girin"
                        autoComplete="new-password"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="flex justify-end pt-1">
                <Button type="submit" size="md" disabled={sifrePending}>
                  {sifrePending ? (
                    <>
                      <Spinner className="h-4 w-4" />
                      Güncelleniyor…
                    </>
                  ) : (
                    'Şifreyi Güncelle'
                  )}
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>

      {/* ── 2FA onay modalları ─────────────────────────────────────────── */}
      <TotpOnayDialog
        open={yenileDialogAcik}
        onOpenChange={setYenileDialogAcik}
        baslik="Kurtarma Kodlarını Yenile"
        aciklama="Yeni kodlar üretmek için güncel doğrulama kodunuzu girin. Eski kodlar geçersiz olur."
        onayButonu="Yenile"
        onConfirm={async (kod) => {
          await yenileMut.mutateAsync(kod);
        }}
      />
      <Kaldir2FADialog
        open={kaldirDialogAcik}
        onOpenChange={setKaldirDialogAcik}
        onConfirm={async (body) => {
          await kaldirMut.mutateAsync(body);
        }}
      />
    </div>
  );
}
