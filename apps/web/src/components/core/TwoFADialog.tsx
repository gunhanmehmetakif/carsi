'use client';

/**
 * TwoFADialog — ad-yazma + TOTP 2FA onay modalı (FRONTEND.md §7.5, DESIGN §8.8).
 * Yıkıcı işlemlerde: firma/modül adı elle yazılır + 6 haneli TOTP girilir.
 * İkisi de geçerliyse onay butonu aktif olur.
 */
import * as React from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { OtpInput } from '@/components/ui/otp-input';
import { cn } from '@/lib/utils';

export interface TwoFADialogConfirmPayload {
  onayAdi: string;
  totpKodu: string;
}

export interface TwoFADialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** Modal başlığı (örn. "Köşe Kafe firmasını sil"). */
  baslik: string;
  /** Açıklama metni. */
  aciklama?: string;
  /**
   * Onaylanacak ad (örn. firma adı). Kullanıcı bunu elle yazmalıdır.
   * Eşleşmezse onay butonu disabled.
   */
  onayAdi: string;
  onayButonu?: string;
  islem?: boolean;
  onConfirm(payload: TwoFADialogConfirmPayload): void | Promise<void>;
}

export function TwoFADialog({
  open,
  onOpenChange,
  baslik,
  aciklama,
  onayAdi,
  onayButonu = 'Sil',
  islem = false,
  onConfirm,
}: TwoFADialogProps) {
  const [yazilan, setYazilan] = React.useState('');
  const [totpKodu, setTotpKodu] = React.useState('');
  const [totpHata, setTotpHata] = React.useState(false);
  const [loading, setLoading] = React.useState(false);

  const adEslesti = yazilan.trim() === onayAdi.trim();
  const totpTamam = totpKodu.length === 6;
  const disabled = islem || loading || !adEslesti || !totpTamam;

  React.useEffect(() => {
    if (!open) {
      setYazilan('');
      setTotpKodu('');
      setTotpHata(false);
    }
  }, [open]);

  function handleTotpChange(v: string) {
    setTotpKodu(v);
    if (totpHata) setTotpHata(false);
  }

  async function handleConfirm() {
    if (disabled) return;
    setLoading(true);
    try {
      await onConfirm({ onayAdi: yazilan.trim(), totpKodu });
      onOpenChange(false);
    } catch {
      // TOTP kodu hatalı/reddedildi — kullanıcıya OtpInput üzerinde göster
      setTotpHata(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !loading && onOpenChange(o)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 shrink-0 text-core-danger" aria-hidden />
            <DialogTitle className="text-core-danger">{baslik}</DialogTitle>
          </div>
          {aciklama && <DialogDescription>{aciklama}</DialogDescription>}
        </DialogHeader>

        <div className="flex flex-col gap-4 py-1">
          {/* Ad onayı */}
          <div className="flex flex-col gap-2">
            <p className="text-sm text-core-muted">
              Onaylamak için{' '}
              <span className="font-medium text-core-fg">
                &ldquo;{onayAdi}&rdquo;
              </span>{' '}
              yazın:
            </p>
            <Input
              value={yazilan}
              onChange={(e) => setYazilan(e.target.value)}
              placeholder={onayAdi}
              autoComplete="off"
              disabled={loading}
              className={cn(
                yazilan && !adEslesti && 'border-core-danger bg-core-danger-soft',
              )}
            />
          </div>

          {/* TOTP kodu */}
          <div className="flex flex-col gap-2">
            <p className="text-sm text-core-muted">
              Kimlik doğrulayıcı uygulamanızdaki 6 haneli kodu girin:
            </p>
            <OtpInput
              value={totpKodu}
              onChange={handleTotpChange}
              disabled={loading}
              hasError={totpHata}
            />
          </div>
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
            disabled={disabled}
            onClick={handleConfirm}
          >
            {loading ? 'İşleniyor…' : onayButonu}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
