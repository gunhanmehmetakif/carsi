/**
 * Randevu — paylaşılan frontend tipleri (packages/shared-types'ta yok; qrApi
 * deseninde modül kendi tanımlar). Backend yanıt şekliyle (camelCase) birebir.
 */

export interface RandevuAyar {
  randevuSuresiDk: 15 | 30 | 45 | 60;
  cokluCalisanAcik: boolean;
  onayModu: 'otomatik' | 'manuel';
  varsayilanDil: string;
  spamPenceresiGun: number;
  randevuOncedenAlmaDk: number;
}

export interface RandevuCalismaSaatiAralik {
  id?: string;
  gun: number; // 0=Pazar..6=Cumartesi
  baslangic: string; // HH:mm
  bitis: string; // HH:mm
}

export interface RandevuCalismaSaatiSonuc {
  aralikar: RandevuCalismaSaatiAralik[];
  etkilenenRandevular: { id: string; tarih: string; saat: string }[];
}

export interface RandevuTatil {
  id: string;
  tarih: string; // YYYY-MM-DD
  aciklama: string | null;
}

export interface RandevuSebep {
  id: string;
  ad: string;
  sira: number;
  aktif: boolean;
  ozelNitelikli: boolean;
}

export interface RandevuSebepCeviri {
  id: string;
  sebepId: string;
  dilKodu: string;
  ad: string;
}

export interface RandevuCalisan {
  id: string;
  ad: string;
  sira: number;
  aktif: boolean;
}

/** n8n yetkili personel numarası (prd-randevu-n8n.md §4.3) — telefon yalnız maskeli döner. */
export interface RandevuYetkiliTelefon {
  id: string;
  ad: string | null;
  aktif: boolean;
  telefonMaskeli: string;
}

export interface RandevuEtiket {
  id: string;
  ad: string;
  renk: string | null;
  sira: number;
  aktif: boolean;
}

export interface RandevuDil {
  id: string;
  dilKodu: string;
  ad: string;
  aktif: boolean;
  varsayilan: boolean;
}

export interface RandevuOzetKisi {
  id: string;
  saat: string;
  bitisSaat: string;
  kisiAd: string;
  kisiSoyad: string;
  sebep: string | null;
  durum: 'beklemede' | 'aktif' | 'tamamlandi' | 'gelmedi' | 'iptal';
  kaynak: 'panel' | 'api';
  olusturan: string;
}

export interface RandevuOzet {
  kpi: {
    bugun: number;
    kalan: number;
    bekleyen: number;
    hafta: number;
    ay: number;
    sonraki: { saat: string; kisi: string; sebep: string | null } | null;
  };
  randevular: RandevuOzetKisi[];
}

export interface RandevuTakvimGun {
  dolu: boolean;
  randevuSayisi: number;
}

export interface RandevuTakvim {
  gunler: Record<string, RandevuTakvimGun>;
}

export interface RandevuGunSlot {
  saat: string;
  dolu: boolean;
  randevu: {
    id: string;
    kisiAd: string;
    kisiSoyad: string;
    sebep: string | null;
    kaynak: 'panel' | 'api';
    durum: string;
  } | null;
}

export interface RandevuGun {
  tarih: string;
  aralikar: { baslangic: string; bitis: string }[];
  randevuSuresiDk: number;
  slotlar: RandevuGunSlot[];
}

export const HAFTA_GUNLERI = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

// ── R2 — randevu CRUD + yaşam döngüsü ───────────────────────────────────────

export type RandevuDurum = 'beklemede' | 'aktif' | 'tamamlandi' | 'gelmedi' | 'iptal';

export interface RandevuOlusturSonuc {
  id: string;
  durum: RandevuDurum;
  gecmisUyari?: boolean;
  takipRandevuId?: string | null;
}

export interface RandevuListeSatiri {
  id: string;
  tarih: string;
  saat: string;
  bitisSaat: string;
  kisiAd: string;
  kisiSoyad: string;
  telefon: string;
  sebep: string | null;
  kaynak: 'panel' | 'api';
  durum: RandevuDurum;
  calisanId: string | null;
  calisan: string | null;
  etiketler: { id: string; ad: string; renk: string | null }[];
  not?: string | null;
  olusturan: string;
}

export interface RandevuListeMeta {
  sayfa: number;
  adet: number;
  toplam: number;
  toplamSayfa: number;
}

export interface RandevuKvkkOnayBilgisi {
  onay: boolean | null;
  tarih: string | null;
  metinId: string | null;
}

export interface RandevuDetayDto {
  id: string;
  tarih: string;
  saat: string;
  bitisSaat: string;
  kisiAd: string;
  kisiSoyad: string;
  telefon: string;
  sebepId: string | null;
  sebep: string | null;
  digerSebep: string | null;
  kaynak: 'panel' | 'api';
  olusturan: string;
  createdAt: string;
  durum: RandevuDurum;
  calisanId: string | null;
  calisan: string | null;
  not: string | null;
  etiketler: { id: string; ad: string; renk: string | null }[];
  iptalEden: string | null;
  iptalTarihi: string | null;
  tamamlama: { tamamlayan: string | null; tarih: string | null; not: string | null; takipRandevuId: string | null } | null;
  kvkk: { aydinlatma: RandevuKvkkOnayBilgisi; acikRiza: RandevuKvkkOnayBilgisi };
  gecmisRandevular: { id: string; tarih: string; saat: string; sebep: string | null; durum: RandevuDurum }[];
}

export interface RandevuKvkkMetinYayinda {
  id: string;
  versiyonNo: number;
  hash: string;
  kaynak: 'firma' | 'platform';
  dilKodu: string;
  icerik: string;
}

export interface RandevuKvkkTurBilgisi {
  yayinda: RandevuKvkkMetinYayinda | null;
  gecmis: { id: string; versiyonNo: number; hash: string; dilKodu: string; tarih: string }[];
}

export interface RandevuKvkkDto {
  aydinlatma: RandevuKvkkTurBilgisi;
  acikRiza: RandevuKvkkTurBilgisi;
}

export interface RandevuKvkkVarsayilanYayinda {
  id: string;
  versiyonNo: number;
  hash: string;
  dilKodu: string;
  icerik: string;
}

export interface RandevuKvkkVarsayilanTurBilgisi {
  yayinda: RandevuKvkkVarsayilanYayinda | null;
  gecmis: { id: string; versiyonNo: number; hash: string; dilKodu: string; tarih: string }[];
}

export interface RandevuKvkkVarsayilanDto {
  aydinlatma: RandevuKvkkVarsayilanTurBilgisi;
  acikRiza: RandevuKvkkVarsayilanTurBilgisi;
}
