/**
 * @kodbox/module-contract
 *
 * Modül manifest TİPİ — MODULE-STANDARD.md §3.2 şablonundaki şeklin TypeScript
 * karşılığı. Bu paket SADECE sözleşmeyi (tip) tanımlar; Faz 0'da hiçbir modül
 * (qr-menu / duyuru) henüz bu tipi kullanmaz. Modüller Faz 3-4'te self-register
 * olurken bu sözleşmeye uyar (backend `*.manifest.ts` + frontend `manifest.ts`
 * AYNI sözleşmeyi paylaşır — BACKEND.md §1).
 */

/** Sidebar kaydı: 1 sayfa → düz link, >1 sayfa → açılır grup (MODULE-STANDARD §1.2). */
export type ModuleSidebarTip = "link" | "grup";

/** Dosya/medya görünürlük politikası (manifest ilanı; prd.md Dosya Depolama). */
export type ModuleDosyaGorunurluk = "public" | "private" | "yok";

/** Sidebar'da listelenecek tek bir modül sayfası. */
export interface ModuleSidebarSayfa {
  /** Görünen ad (TR). */
  ad: string;
  /** Panel route'u (Türkçe slug), örn. "/qr-menu/urunler". */
  yol: string;
  /**
   * Bu sayfanın gerektirdiği capability (varsa). `<modül>.<kaynak>.<aksiyon>`
   * veya joker (`qr.urun.*`). Görünürlük entitlement ∩ grant ile belirlenir.
   */
  capability?: string;
  /**
   * İç-özellik entitlement'ı (varsa). Yalnız bu aile açıksa menüde işlenir,
   * örn. "qr.garson_cagri.*" (prd.md iç-özellik toggle).
   */
  icOzellik?: string;
}

export interface ModuleSidebar {
  tip: ModuleSidebarTip;
  sayfalar: ModuleSidebarSayfa[];
}

/**
 * Misafir (anonim) yüzey ilanı — genel desen (QR'a özel değil; FRONTEND.md §3.1).
 * Modül misafir yüzeyi sunmuyorsa manifest'te `misafirYuzey: null`.
 */
export interface ModuleMisafirYuzey {
  /** Misafir yol öneki, örn. "/menu" → qr.kodbox.com.tr/{slug}/menu/... */
  yolOneki: string;
  /** Public (misafire açık) veri kümeleri, örn. ["menu", "kategori", "urun"]. */
  publicVeri: string[];
  /** Entitlement'a bağlı izinli yazma eylemleri, örn. ["garson_cagri.olustur"]. */
  yazmaEylemleri: string[];
}

/**
 * Bir modülün self-register manifesti (MODULE-STANDARD.md §3.2).
 * Yüzey adlandırması (id ≠ panel route ≠ API öneki) için bkz. §1.13.
 */
export interface ModuleManifest {
  /** Modül kimliği — kısa, tekil, lowercase/kebab (örn. "qr", "duyuru"). */
  id: string;
  /** Görünen ad (TR). */
  ad: string;
  /** lucide-react ikon adı (DESIGN.md §8.1 ile uyumlu). */
  ikon: string;
  /** Sağladığı capability'ler: `<modül>.<kaynak>.<aksiyon>` listesi. */
  capabilities: string[];
  /** Toggle'lanabilir iç-özellik entitlement'ları (yoksa boş dizi). */
  icOzellikler: string[];
  /** Sidebar/route kaydı (1 sayfa = link, >1 = grup). */
  sidebar: ModuleSidebar;
  /** Modülün sahip olduğu tablolar — her biri fail-closed RLS taşır. */
  tablolar: string[];
  /** Yayılan realtime event tipleri (örn. "qr.garson_cagri.yeni"). */
  realtimeEventler: string[];
  /** Şifrelenecek hassas alanlar (yoksa boş dizi = açıkça "yok"). */
  hassasAlanlar: string[];
  /** Dosya/medya görünürlük politikası. */
  dosyaGorunurluk: ModuleDosyaGorunurluk;
  /** Misafir yüzey ilanı (yoksa null). */
  misafirYuzey: ModuleMisafirYuzey | null;
  /**
   * Dışa açılan kapı (public interface) imzaları — yalnızca dokümantasyon
   * amaçlı string listesi, örn. "aktifDuyurulariGetir(tenantId)".
   */
  kapi: string[];
}
