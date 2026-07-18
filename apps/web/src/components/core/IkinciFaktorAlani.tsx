'use client';

/**
 * IkinciFaktorAlani — hassas işlemlerde ortak ikinci-faktör giriş alanı.
 * Üç yöntem: Authenticator (TOTP) · Kurtarma kodu · E-posta kodu + hesap şifresi.
 * Varsayılan TOTP; "Kodunuz yok mu?" ile kurtarma kodu / e-posta seçenekleri.
 * Geçerli bir faktör oluştuğunda `onChange(deger)` çağrılır, aksi halde `null`.
 */
import * as React from 'react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { OtpInput } from '@/components/ui/otp-input';
import { Button } from '@/components/ui/button';
import { meApi } from '@/lib/api/endpoints';

export type IkinciFaktorDeger =
  | { totpKodu: string }
  | { kurtarmaKodu: string }
  | { epostaKodu: string; sifre: string };

type Mod = 'totp' | 'kurtarma' | 'eposta';

export function IkinciFaktorAlani({
  onChange,
  disabled,
  hata,
}: {
  onChange(deger: IkinciFaktorDeger | null): void;
  disabled?: boolean;
  hata?: string | null;
}) {
  const [mod, setMod] = React.useState<Mod>('totp');
  const [totp, setTotp] = React.useState('');
  const [kurtarma, setKurtarma] = React.useState('');
  const [epostaKodu, setEpostaKodu] = React.useState('');
  const [sifre, setSifre] = React.useState('');
  const [epostaGonderildi, setEpostaGonderildi] = React.useState(false);
  const [gonderiliyor, setGonderiliyor] = React.useState(false);

  // onChange kimliği her render değişebilir; effect'i tetiklememesi için ref'te tut.
  const onChangeRef = React.useRef(onChange);
  React.useEffect(() => {
    onChangeRef.current = onChange;
  });

  // Girdi değiştikçe geçerli faktörü üst bileşene bildir.
  React.useEffect(() => {
    let deger: IkinciFaktorDeger | null = null;
    if (mod === 'totp') {
      if (totp.length === 6) deger = { totpKodu: totp };
    } else if (mod === 'kurtarma') {
      const k = kurtarma.trim().toUpperCase().replace(/\s+/g, '');
      if (/^[0-9A-F]{10}$/.test(k)) deger = { kurtarmaKodu: k };
    } else if (epostaKodu.length === 6 && sifre.length > 0) {
      deger = { epostaKodu, sifre };
    }
    onChangeRef.current(deger);
  }, [mod, totp, kurtarma, epostaKodu, sifre]);

  async function kodGonder() {
    setGonderiliyor(true);
    try {
      await meApi.twoFaEmailCode();
      setEpostaGonderildi(true);
      toast.success('Doğrulama kodu e-postanıza gönderildi');
    } catch {
      toast.error('Kod gönderilemedi. Lütfen tekrar deneyin.');
    } finally {
      setGonderiliyor(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {mod === 'totp' && (
        <>
          <p className="text-sm text-core-muted">
            Authenticator uygulamanızdaki 6 haneli kod:
          </p>
          <OtpInput
            value={totp}
            onChange={setTotp}
            disabled={disabled}
            hasError={!!hata}
          />
        </>
      )}

      {mod === 'kurtarma' && (
        <>
          <p className="text-sm text-core-muted">Kurtarma kodunuz (10 karakter):</p>
          <Input
            value={kurtarma}
            onChange={(e) => setKurtarma(e.target.value)}
            placeholder="A1B2C3D4E5"
            autoComplete="off"
            disabled={disabled}
            className="font-mono uppercase tracking-widest"
          />
        </>
      )}

      {mod === 'eposta' &&
        (!epostaGonderildi ? (
          <>
            <p className="text-sm text-core-muted">
              Hesabınızın e-postasına 6 haneli bir doğrulama kodu gönderelim.
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="self-start"
              onClick={kodGonder}
              disabled={disabled || gonderiliyor}
            >
              {gonderiliyor ? 'Gönderiliyor…' : 'E-postama kod gönder'}
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm text-core-muted">E-postanıza gelen 6 haneli kod:</p>
            <OtpInput
              value={epostaKodu}
              onChange={setEpostaKodu}
              disabled={disabled}
              hasError={!!hata}
            />
            <p className="text-sm text-core-muted">Hesap şifreniz:</p>
            <Input
              type="password"
              value={sifre}
              onChange={(e) => setSifre(e.target.value)}
              placeholder="Şifreniz"
              autoComplete="current-password"
              disabled={disabled}
            />
            <button
              type="button"
              className="self-start text-xs text-core-muted underline hover:text-core-fg"
              onClick={kodGonder}
              disabled={gonderiliyor}
            >
              Kod gelmedi mi? Tekrar gönder
            </button>
          </>
        ))}

      {hata && <p className="text-sm text-core-danger">{hata}</p>}

      {/* Yöntem geçişleri */}
      {mod === 'totp' ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-core-muted">
          <span>Kodunuz yok mu?</span>
          <button
            type="button"
            className="underline hover:text-core-fg"
            onClick={() => setMod('kurtarma')}
          >
            Kurtarma kodu
          </button>
          <span aria-hidden>·</span>
          <button
            type="button"
            className="underline hover:text-core-fg"
            onClick={() => setMod('eposta')}
          >
            E-posta ile doğrula
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-core-muted">
          <button
            type="button"
            className="underline hover:text-core-fg"
            onClick={() => setMod('totp')}
          >
            Authenticator kodu ile
          </button>
          <span aria-hidden>·</span>
          <button
            type="button"
            className="underline hover:text-core-fg"
            onClick={() => setMod(mod === 'kurtarma' ? 'eposta' : 'kurtarma')}
          >
            {mod === 'kurtarma' ? 'E-posta ile doğrula' : 'Kurtarma kodu'}
          </button>
        </div>
      )}
    </div>
  );
}
