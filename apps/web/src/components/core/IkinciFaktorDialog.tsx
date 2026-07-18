'use client';

/**
 * IkinciFaktorDialog — ikinci-faktör doğrulaması isteyen genel onay modalı.
 * 2FA kaldırma ve kurtarma kodu yenileme gibi (ad-yazma GEREKTİRMEYEN) hassas
 * işlemler için. Ad-yazma + faktör gereken yıkıcı işlemler TwoFADialog kullanır.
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
import { IkinciFaktorAlani, type IkinciFaktorDeger } from './IkinciFaktorAlani';

export function IkinciFaktorDialog({
  open,
  onOpenChange,
  baslik,
  aciklama,
  onayButonu = 'Onayla',
  tehlike = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  baslik: string;
  aciklama?: string;
  onayButonu?: string;
  tehlike?: boolean;
  onConfirm(deger: IkinciFaktorDeger): Promise<void>;
}) {
  const [deger, setDeger] = React.useState<IkinciFaktorDeger | null>(null);
  const [hata, setHata] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (!open) {
      setDeger(null);
      setHata(null);
    }
  }, [open]);

  const handleFaktor = React.useCallback((d: IkinciFaktorDeger | null) => {
    setDeger(d);
    setHata((h) => (h ? null : h));
  }, []);

  async function handleConfirm() {
    if (!deger || loading) return;
    setLoading(true);
    setHata(null);
    try {
      await onConfirm(deger);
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
          <DialogTitle className={tehlike ? 'text-core-danger' : undefined}>
            {baslik}
          </DialogTitle>
          {aciklama && <DialogDescription>{aciklama}</DialogDescription>}
        </DialogHeader>
        <div className="py-1">
          <IkinciFaktorAlani onChange={handleFaktor} disabled={loading} hata={hata} />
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
            variant={tehlike ? 'destructive' : undefined}
            size="md"
            onClick={handleConfirm}
            disabled={!deger || loading}
          >
            {loading ? 'İşleniyor…' : onayButonu}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
