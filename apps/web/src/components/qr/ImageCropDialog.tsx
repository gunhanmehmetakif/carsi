'use client';

/**
 * ImageCropDialog — paylaşılan zorunlu kırpma dialog'u (ürün/kategori/logo
 * görselleri için yeniden kullanılabilir). Kullanıcı pan/zoom ile kadrajı
 * kendi seçer; çıktı her zaman `aspect` oranında, WebP formatında bir File.
 */

import * as React from 'react';
import Cropper, { type Area } from 'react-easy-crop';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

interface ImageCropDialogProps {
  open: boolean;
  imageSrc: string | null;
  /** Hedef en-boy oranı; varsayılan 1 (kare). */
  aspect?: number;
  onCropped: (file: File) => void;
  onCancel: () => void;
}

/** Kırpılan alanı canvas'a çizip WebP File olarak döner. */
async function getCroppedWebpFile(
  imageSrc: string,
  croppedAreaPixels: Area,
): Promise<File> {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Görsel yüklenemedi'));
    img.src = imageSrc;
  });

  const canvas = document.createElement('canvas');
  canvas.width = croppedAreaPixels.width;
  canvas.height = croppedAreaPixels.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas bağlamı oluşturulamadı');

  ctx.drawImage(
    img,
    croppedAreaPixels.x,
    croppedAreaPixels.y,
    croppedAreaPixels.width,
    croppedAreaPixels.height,
    0,
    0,
    croppedAreaPixels.width,
    croppedAreaPixels.height,
  );

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, 'image/webp', 0.9);
  });
  if (!blob) throw new Error('Görsel işlenemedi');

  return new File([blob], 'urun-gorseli.webp', { type: 'image/webp' });
}

export function ImageCropDialog({
  open,
  imageSrc,
  aspect = 1,
  onCropped,
  onCancel,
}: ImageCropDialogProps) {
  const [crop, setCrop] = React.useState({ x: 0, y: 0 });
  const [zoom, setZoom] = React.useState(1);
  const [isliyor, setIsliyor] = React.useState(false);
  const croppedAreaPixelsRef = React.useRef<Area | null>(null);

  // Her açılışta kırpma durumunu sıfırla
  React.useEffect(() => {
    if (open) {
      setCrop({ x: 0, y: 0 });
      setZoom(1);
      croppedAreaPixelsRef.current = null;
    }
  }, [open]);

  async function handleKirp() {
    if (!imageSrc || !croppedAreaPixelsRef.current) return;
    setIsliyor(true);
    try {
      const file = await getCroppedWebpFile(imageSrc, croppedAreaPixelsRef.current);
      onCropped(file);
    } catch {
      // Görsel işlenemedi — kullanıcı tekrar deneyebilir; dialog açık kalır.
    } finally {
      setIsliyor(false);
    }
  }

  return (
    <Dialog
      open={open && !!imageSrc}
      onOpenChange={(o) => {
        if (!o) onCancel();
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Görseli Kırp</DialogTitle>
          <p className="text-sm text-core-muted">
            Ürün fotoğrafınızın menüde görünecek kısmını seçin (kare oran).
          </p>
        </DialogHeader>

        <div className="relative h-72 w-full overflow-hidden rounded-md bg-black">
          {imageSrc && (
            <Cropper
              image={imageSrc}
              crop={crop}
              zoom={zoom}
              aspect={aspect}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={(_croppedArea, croppedAreaPixels) => {
                croppedAreaPixelsRef.current = croppedAreaPixels;
              }}
            />
          )}
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-core-muted">Yakınlaştır</span>
          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="flex-1 accent-core-accent"
            aria-label="Yakınlaştırma"
          />
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            size="md"
            onClick={onCancel}
            disabled={isliyor}
          >
            Vazgeç
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={handleKirp}
            disabled={isliyor}
          >
            {isliyor && <Spinner className="mr-1" />}
            Kırp ve Kaydet
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
