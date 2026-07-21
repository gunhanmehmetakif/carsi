'use client';

/**
 * Randevu realtime toast katmanı — PRD "Realtime Event'leri & Socket.io Planı"
 * (v1.8) sayfa-event matrisi + toast kuralları + çift-toast önlemi.
 *
 * - Payload **PII taşımaz** (yalnız `{id,...}`); toast mesajları da PII'siz.
 * - 6 event'e SABİT sayıda `useRealtime` çağrısıyla abone olunur (döngüde hook YOK).
 * - Her event her sayfada `['randevu']` cache'ini invalidate eder (mevcut davranış);
 *   toast yalnız sayfa-event matrisine göre gösterilir.
 * - **Çift-toast önlemi:** işlemi başlatan istemci `kendiIsleminiIsaretle(id)` ile
 *   randevu id'sini kısa süre işaretler; socket'ten aynı id için gelen event'te
 *   ikinci (sunucu kaynaklı) toast üretilmez — kendi iyimser toast'ı zaten gösterildi.
 *   (PRD'nin `pendingActionId` deseninin, ayrı actionId gerektirmeyen id-tabanlı hali.)
 */
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useRealtime } from '@/lib/realtime';

const TTL_MS = 8000;
const sonIslemler = new Map<string, number>();

/** İşlemi başlatan istemci: bu randevu için gelecek socket toast'ını bastır. */
export function kendiIsleminiIsaretle(id: string): void {
  sonIslemler.set(id, Date.now() + TTL_MS);
}

function kendiIslemiMi(id?: string): boolean {
  if (!id) return false;
  const bitis = sonIslemler.get(id);
  if (bitis == null) return false;
  sonIslemler.delete(id);
  return bitis > Date.now();
}

type RandevuSayfa = 'hub' | 'liste' | 'talepler';
type RandevuEvent = 'yeni' | 'beklemede' | 'onaylandi' | 'tamamlandi' | 'gelmedi' | 'iptal';

const MESAJ: Record<RandevuEvent, string> = {
  yeni: 'Yeni randevu alındı',
  beklemede: 'Onay bekleyen yeni randevu talebi',
  onaylandi: 'Randevu onaylandı',
  tamamlandi: 'Randevu tamamlandı',
  gelmedi: "Randevu 'gelmedi' olarak işaretlendi",
  iptal: 'Randevu iptal edildi',
};

/** Sayfa-event toast matrisi (PRD "Toast Bildirimleri" tablosu). */
const TOAST_MATRIS: Record<RandevuSayfa, RandevuEvent[]> = {
  hub: ['beklemede', 'tamamlandi', 'gelmedi', 'iptal'],
  liste: ['yeni', 'tamamlandi', 'gelmedi', 'iptal'],
  talepler: ['beklemede', 'onaylandi'],
};

function toastGoster(event: RandevuEvent): void {
  if (event === 'beklemede' || event === 'yeni') toast.info(MESAJ[event]);
  else if (event === 'iptal') toast(MESAJ[event]);
  else toast.success(MESAJ[event]);
}

/**
 * Bir randevu sayfası için 6 realtime event aboneliği + matrise göre toast.
 * `useRealtimeMany` kullanılmaz: event adını handler'a geçirmediğinden hangi
 * event'in geldiği bilinemez — bu yüzden 6 sabit `useRealtime` çağrısı.
 */
export function useRandevuRealtime(sayfa: RandevuSayfa): void {
  const queryClient = useQueryClient();

  const isle = (event: RandevuEvent, payload: unknown): void => {
    void queryClient.invalidateQueries({ queryKey: ['randevu'] });
    const id = (payload as { id?: string } | undefined)?.id;
    if (kendiIslemiMi(id)) return;
    if (TOAST_MATRIS[sayfa].includes(event)) toastGoster(event);
  };

  useRealtime('randevu.randevu.yeni', (p) => isle('yeni', p));
  useRealtime('randevu.randevu.beklemede', (p) => isle('beklemede', p));
  useRealtime('randevu.randevu.onaylandi', (p) => isle('onaylandi', p));
  useRealtime('randevu.randevu.tamamlandi', (p) => isle('tamamlandi', p));
  useRealtime('randevu.randevu.gelmedi', (p) => isle('gelmedi', p));
  useRealtime('randevu.randevu.iptal', (p) => isle('iptal', p));
}
