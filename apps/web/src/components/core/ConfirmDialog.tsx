'use client';

/**
 * ConfirmDialog — standart onay modalı (DESIGN.md §8.8).
 * Yıkıcı olmayan işlemler: sadece buton.
 * Yıkıcı işlemler: ad-yazma zorunlu (name match) + destructive buton.
 * 2FA gerektiren işlemler: TwoFADialog kullanır (ayrı bileşen).
 */
import * as React from 'react';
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
import { cn } from '@/lib/utils';

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  baslik: string;
  aciklama?: string;
  /** Yıkıcı işlemse: onay için yazılması gereken ad (eşleşmezse buton disabled). */
  onayAdi?: string;
  onayButonu?: string;
  iptalButonu?: string;
  /** destructive → kırmızı onay butonu. */
  yikici?: boolean;
  islem?: boolean;
  onConfirm(): void | Promise<void>;
  children?: React.ReactNode;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  baslik,
  aciklama,
  onayAdi,
  onayButonu = 'Onayla',
  iptalButonu = 'Vazgeç',
  yikici = false,
  islem = false,
  onConfirm,
  children,
}: ConfirmDialogProps) {
  const [yazilan, setYazilan] = React.useState('');
  const [loading, setLoading] = React.useState(false);

  const adEslesti = !onayAdi || yazilan.trim() === onayAdi.trim();
  const disabled = islem || loading || !adEslesti;

  // Dialog kapanınca input'u temizle
  React.useEffect(() => {
    if (!open) setYazilan('');
  }, [open]);

  async function handleConfirm() {
    if (disabled) return;
    setLoading(true);
    try {
      await onConfirm();
      onOpenChange(false);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !loading && onOpenChange(o)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle
            className={cn(yikici && 'text-core-danger')}
          >
            {baslik}
          </DialogTitle>
          {aciklama && (
            <DialogDescription>{aciklama}</DialogDescription>
          )}
        </DialogHeader>

        {children && <div className="py-1">{children}</div>}

        {/* Ad-yazma onayı (yıkıcı işlemler — FRONTEND §7.5) */}
        {onayAdi && (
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
            />
          </div>
        )}

        <DialogFooter>
          <Button
            variant="secondary"
            size="md"
            onClick={() => onOpenChange(false)}
            disabled={loading}
          >
            {iptalButonu}
          </Button>
          <Button
            variant={yikici ? 'destructive' : 'primary'}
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
