'use client';

/**
 * LeadSonucTablosu — Excel-benzeri arama sonuç tablosu (MODULE-STANDARD §1.1
 * modül izolasyonu — genel `DataTable`'a dokunulmaz, bu bileşen yalnız bu modülde
 * yaşar).
 *
 * DESIGN.md §8.3 (Veri Tablosu) token'ları: başlık zemin `--core-surface-2` 12px
 * caption `--core-muted`; satır min 44px, alt hairline `--core-border`, **zebra
 * YOK** (yalnız hover); numerik kolonlar mono+tabular-nums sağa hizalı.
 *
 * Excel-benzeri ek davranışlar (kullanıcı isteği):
 *   - Sürükle-genişlet sütun (th sağ kenarında tutamaç).
 *   - Sabit (sticky) başlık — dikey kaydırma kap içinde, yatay kaydırma da kapta.
 *   - Tüm satırlarda boş olan sütun otomatik gizlenir (gereksiz boşluk olmasın).
 *   - Metin hücresine tıkla-kopyala; link hücrelerinde ayrı kopyala ikonu.
 */
import * as React from 'react';
import { Copy, ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';

export interface LeadSonucRow {
  id: string;
  isim: string;
  telefon: string | null;
  adres: string | null;
  website: string | null;
  rating: string | null;
  yorumSayisi: number | null;
  veri: {
    webEmail?: string | null;
    webWhatsapp?: string | null;
    webInstagram?: string | null;
    webFacebook?: string | null;
    webX?: string | null;
    webYoutube?: string | null;
    webLinkedin?: string | null;
    webTiktok?: string | null;
    webPinterest?: string | null;
    webSnapchat?: string | null;
  } | null;
}

interface KolonTanim {
  key: string;
  baslik: string;
  minGenislik: number;
  varsayilanGenislik: number;
  al: (row: LeadSonucRow, index: number) => string | null;
  tur: 'metin' | 'link' | 'sayi';
}

const KOLONLAR: KolonTanim[] = [
  { key: 'sira', baslik: '#', minGenislik: 40, varsayilanGenislik: 48, al: (_r, i) => String(i + 1), tur: 'sayi' },
  { key: 'isim', baslik: 'İsim', minGenislik: 120, varsayilanGenislik: 220, al: (r) => r.isim, tur: 'metin' },
  { key: 'telefon', baslik: 'Telefon', minGenislik: 100, varsayilanGenislik: 140, al: (r) => r.telefon, tur: 'metin' },
  { key: 'webEmail', baslik: 'E-posta', minGenislik: 120, varsayilanGenislik: 200, al: (r) => r.veri?.webEmail ?? null, tur: 'metin' },
  { key: 'webWhatsapp', baslik: 'WhatsApp', minGenislik: 100, varsayilanGenislik: 160, al: (r) => r.veri?.webWhatsapp ?? null, tur: 'link' },
  { key: 'website', baslik: 'Website', minGenislik: 120, varsayilanGenislik: 200, al: (r) => r.website, tur: 'link' },
  { key: 'webInstagram', baslik: 'Instagram', minGenislik: 100, varsayilanGenislik: 180, al: (r) => r.veri?.webInstagram ?? null, tur: 'link' },
  { key: 'webFacebook', baslik: 'Facebook', minGenislik: 100, varsayilanGenislik: 180, al: (r) => r.veri?.webFacebook ?? null, tur: 'link' },
  { key: 'webX', baslik: 'X', minGenislik: 90, varsayilanGenislik: 160, al: (r) => r.veri?.webX ?? null, tur: 'link' },
  { key: 'webYoutube', baslik: 'YouTube', minGenislik: 100, varsayilanGenislik: 180, al: (r) => r.veri?.webYoutube ?? null, tur: 'link' },
  { key: 'webLinkedin', baslik: 'LinkedIn', minGenislik: 100, varsayilanGenislik: 180, al: (r) => r.veri?.webLinkedin ?? null, tur: 'link' },
  { key: 'webTiktok', baslik: 'TikTok', minGenislik: 90, varsayilanGenislik: 160, al: (r) => r.veri?.webTiktok ?? null, tur: 'link' },
  { key: 'webPinterest', baslik: 'Pinterest', minGenislik: 100, varsayilanGenislik: 180, al: (r) => r.veri?.webPinterest ?? null, tur: 'link' },
  { key: 'webSnapchat', baslik: 'Snapchat', minGenislik: 100, varsayilanGenislik: 180, al: (r) => r.veri?.webSnapchat ?? null, tur: 'link' },
  { key: 'adres', baslik: 'Adres', minGenislik: 160, varsayilanGenislik: 280, al: (r) => r.adres, tur: 'metin' },
  { key: 'rating', baslik: 'Puan', minGenislik: 70, varsayilanGenislik: 80, al: (r) => r.rating, tur: 'sayi' },
  { key: 'yorumSayisi', baslik: 'Yorum', minGenislik: 70, varsayilanGenislik: 90, al: (r) => (r.yorumSayisi != null ? String(r.yorumSayisi) : null), tur: 'sayi' },
];

function bosMu(v: string | null): boolean {
  return v == null || v.trim() === '';
}

function linkeCevir(url: string): string {
  return url.startsWith('http') ? url : `https://${url}`;
}

async function kopyala(deger: string) {
  try {
    await navigator.clipboard.writeText(deger);
    toast.success('Kopyalandı');
  } catch {
    toast.error('Kopyalanamadı');
  }
}

export function LeadSonucTablosu({ sonuclar }: { sonuclar: LeadSonucRow[] }) {
  // Boş sütunları hesapla (sira hariç, her zaman görünür)
  const gorunurKolonlar = React.useMemo(
    () =>
      KOLONLAR.filter(
        (k) => k.key === 'sira' || sonuclar.some((row, i) => !bosMu(k.al(row, i))),
      ),
    [sonuclar],
  );

  const [genislikler, setGenislikler] = React.useState<Record<string, number>>(() =>
    Object.fromEntries(KOLONLAR.map((k) => [k.key, k.varsayilanGenislik])),
  );

  const surukleRef = React.useRef<{ key: string; startX: number; startWidth: number; min: number } | null>(null);

  const handleMouseMove = React.useCallback((e: MouseEvent) => {
    const s = surukleRef.current;
    if (!s) return;
    const delta = e.clientX - s.startX;
    const yeni = Math.max(s.min, s.startWidth + delta);
    setGenislikler((prev) => ({ ...prev, [s.key]: yeni }));
  }, []);

  const handleMouseUp = React.useCallback(() => {
    surukleRef.current = null;
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('mouseup', handleMouseUp);
  }, [handleMouseMove]);

  function handleMouseDown(e: React.MouseEvent, kolon: KolonTanim) {
    e.preventDefault();
    surukleRef.current = {
      key: kolon.key,
      startX: e.clientX,
      startWidth: genislikler[kolon.key] ?? kolon.varsayilanGenislik,
      min: kolon.minGenislik,
    };
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  }

  React.useEffect(() => {
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  const toplamGenislik = gorunurKolonlar.reduce((sum, k) => sum + (genislikler[k.key] ?? k.varsayilanGenislik), 0);

  return (
    <div
      className="relative overflow-auto rounded-[var(--radius-md)] border border-core-border"
      style={{ maxHeight: '70vh' }}
    >
      <table style={{ tableLayout: 'fixed', width: toplamGenislik, minWidth: '100%' }}>
        <colgroup>
          {gorunurKolonlar.map((k) => (
            <col key={k.key} style={{ width: genislikler[k.key] ?? k.varsayilanGenislik }} />
          ))}
        </colgroup>
        <thead className="sticky top-0 z-10 bg-core-surface-2">
          <tr>
            {gorunurKolonlar.map((k) => (
              <th
                key={k.key}
                className={cn(
                  'relative select-none border-b border-core-border px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-core-muted',
                  k.tur === 'sayi' && 'text-right',
                )}
              >
                {k.baslik}
                <div
                  onMouseDown={(e) => handleMouseDown(e, k)}
                  className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-core-accent/40"
                  role="separator"
                  aria-orientation="vertical"
                  aria-label={`${k.baslik} sütun genişliği`}
                />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sonuclar.map((row, i) => (
            <tr key={row.id} className="h-11 border-b border-core-border last:border-0 hover:bg-core-surface-2">
              {gorunurKolonlar.map((k) => {
                const deger = k.al(row, i);
                if (bosMu(deger)) {
                  return (
                    <td key={k.key} className="truncate px-3 py-2 text-sm text-core-muted">
                      —
                    </td>
                  );
                }
                if (k.tur === 'link') {
                  const href = linkeCevir(deger!);
                  return (
                    <td key={k.key} className="group px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="truncate text-sm text-core-accent hover:underline"
                          title={deger!}
                        >
                          {deger}
                        </a>
                        <button
                          type="button"
                          onClick={() => void kopyala(deger!)}
                          className="shrink-0 rounded-[var(--radius-sm)] p-0.5 text-core-muted opacity-0 hover:bg-core-surface hover:text-core-fg group-hover:opacity-100"
                          aria-label="Kopyala"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                        <ExternalLink className="h-3 w-3 shrink-0 text-core-muted opacity-0 group-hover:opacity-100" />
                      </div>
                    </td>
                  );
                }
                return (
                  <td
                    key={k.key}
                    onClick={() => void kopyala(deger!)}
                    title="Kopyalamak için tıkla"
                    className={cn(
                      'cursor-pointer truncate px-3 py-2 text-sm text-core-fg hover:bg-core-surface',
                      k.tur === 'sayi' && 'text-right font-mono tabular-nums',
                    )}
                  >
                    {deger}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
