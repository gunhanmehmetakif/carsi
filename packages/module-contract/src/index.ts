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
  /**
   * lucide-react ikon adı (ops.) — modül ana sayfasındaki (hub, §1.18) kısayol
   * kartında kullanılır. Yoksa modülün kendi ikonuna düşülür.
   */
  ikon?: string;
}

/**
 * Sidebar dinamik sayaç rozeti ilanı (ops.) — modül grubu başlığında canlı bir
 * sayı gösterir (örn. randevu "bekleyen talep" sayısı). Yalnızca **bildirim**dir;
 * sayının nasıl çekileceği frontend'de yaşar (isomorphic manifest bir `queryFn`
 * taşıyamaz): web `lib/nav-badges.ts` içindeki registry `kaynak` anahtarını bir
 * fetcher'a çözer. Backend manifest'i bu alanı yalnız drift-parity için taşır,
 * kullanmaz. `capability` verilirse rozet sorgusu yalnız o yetki varken çalışır.
 */
export interface ModuleSidebarRozet {
  /** Frontend nav-badge registry'sindeki semantic anahtar, örn. "randevu.bekleyen". */
  kaynak: string;
  /** Rozet sorgusunun çalışması için gereken capability (ops.) — 401 gürültüsü olmasın. */
  capability?: string;
}

export interface ModuleSidebar {
  tip: ModuleSidebarTip;
  sayfalar: ModuleSidebarSayfa[];
  /**
   * Modülün ana sayfası — hub route'u (MODULE-STANDARD §1.18), örn. "/qr-menu".
   *
   * `tip: "grup"` modüllerde **ZORUNLU** (boot'ta doğrulanır — bkz.
   * `ModulesRegistryService.onModuleInit`). `tip: "link"` modüllerde bulunmaz:
   * tek sayfalı modül zaten kendi hub'ıdır (§1.18 muafiyeti).
   *
   * `sayfalar[].yol`'un hiçbiriyle aynı OLAMAZ — sidebar'da hub başlığın kendisi,
   * sayfalar ise alt satırlardır; aynı yol iki yerde olursa aktif vurgu çakışır.
   */
  anaSayfa?: string;
  /** Grup başlığında canlı sayaç rozeti (ops.) — bkz. `ModuleSidebarRozet`. */
  rozet?: ModuleSidebarRozet;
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
 * Şifrelenecek tek bir hassas (PII / özel nitelikli) alan ilanı — SECURITY.md §13.
 *
 * Bu ilan **dekoratif değildir**: boot'ta `ModulesRegistryService.validateManifests()`
 * her kaydı `information_schema`'ya karşı doğrular (kolon var mı, `text` mi, isim
 * konvansiyonuna uyuyor mu) ve ihlalde uygulamayı **açtırmaz** (sidebar hub kuralıyla
 * aynı fail-fast disiplin).
 *
 * Şifreleme **şeffaf değildir** — modülün kendi servisi `CryptoService.sifrele()` /
 * `.coz()` çağırmak zorundadır. Sebep: rastgele IV'li AES-GCM ile şifreli kolonda
 * `where` eşitliği ve `orderBy` çalışmaz; bunu bir Prisma extension'ı "sihirle"
 * çözemez, yalnız gizler. Eşitlik araması gereken alanlarda `kolonHmac` (blind
 * index) kullanılır.
 */
export interface HassasAlan {
  /** Alanın bulunduğu tablo — modülün kendi `tablolar[]` listesinde olmalı. */
  tablo: string;
  /** Şifreli veriyi tutan kolon. Konvansiyon: `*_sifreli` (text). */
  kolonSifreli: string;
  /**
   * Deterministik blind index kolonu (ops.) — yalnız eşitlik araması gereken
   * alanlarda. Konvansiyon: `*_hmac` (text). Anahtarı firmanın kendi DEK'inden
   * HKDF ile türer → aynı değer farklı firmalarda FARKLI hmac üretir
   * (firmalar arası korelasyon tasarımdan engellenir).
   */
  kolonHmac?: string;
  /** Bu alanın neden hassas sayıldığı (örn. "KVKK özel nitelikli — sağlık verisi"). */
  aciklama?: string;
}

/**
 * Şifrelenecek tek bir hassas (PII / özel nitelikli) alan ilanı — SECURITY.md §13.
 *
 * Bu ilan **dekoratif değildir**: boot'ta `ModulesRegistryService.validateManifests()`
 * her kaydı `information_schema`'ya karşı doğrular (kolon var mı, `text` mi, isim
 * konvansiyonuna uyuyor mu) ve ihlalde uygulamayı **açtırmaz** — sidebar hub kuralıyla
 * aynı fail-fast disiplin.
 *
 * Şifreleme **şeffaf DEĞİLDİR** — modülün kendi servisi `CryptoService.sifrele()` /
 * `.coz()` çağırmak zorundadır. Sebep: rastgele IV'li AES-GCM ile şifreli kolonda
 * `where` eşitliği ve `orderBy` çalışmaz; bunu bir Prisma extension'ı "sihirle"
 * çözemez, yalnız gizler. Eşitlik araması gereken alanlarda `kolonHmac` kullanılır.
 */
export interface HassasAlan {
  /** Alanın bulunduğu tablo — modülün kendi `tablolar[]` listesinde olmalı. */
  tablo: string;
  /** Şifreli veriyi tutan kolon. Konvansiyon: `*_sifreli` (text). */
  kolonSifreli: string;
  /**
   * Deterministik blind index kolonu (ops.) — yalnız eşitlik araması gereken
   * alanlarda. Konvansiyon: `*_hmac` (text). Anahtarı firmanın kendi DEK'inden
   * HKDF ile türer → aynı değer farklı firmalarda **farklı** hmac üretir, yani
   * firmalar arası korelasyon tasarımdan engellenir.
   */
  kolonHmac?: string;
  /** Bu alan neden hassas sayıldı (örn. "KVKK özel nitelikli — sağlık verisi"). */
  aciklama?: string;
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
  /** Kısa açıklama — modül ne işe yarar (detay ekranı kimlik başlığı). */
  aciklama?: string;
  /** Modül sürümü (semver), örn. "1.0.0". */
  surum?: string;
  /** Gruplama etiketi, örn. "Restoran". */
  kategori?: string;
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
  /**
   * Şifrelenecek hassas alanlar (yoksa boş dizi = açıkça "yok").
   * Boot'ta `information_schema`'ya karşı doğrulanır — bkz. `HassasAlan`.
   */
  hassasAlanlar: HassasAlan[];
  /** Dosya/medya görünürlük politikası. */
  dosyaGorunurluk: ModuleDosyaGorunurluk;
  /** Misafir yüzey ilanı (yoksa null). */
  misafirYuzey: ModuleMisafirYuzey | null;
  /**
   * Dışa açılan kapı (public interface) imzaları — yalnızca dokümantasyon
   * amaçlı string listesi, örn. "aktifDuyurulariGetir(tenantId)".
   */
  kapi: string[];
  /**
   * Firma-bazlı ayar/limit şeması (MODULE-STANDARD "Modül Ayar Şeması").
   * Yoksa modülün firma-bazlı ayarı yok demektir (boş dizi/undefined).
   * Değerler `tenant_module.ayarlar` (jsonb) içinde saklanır; enforcement
   * modülün kendi servisinin sorumluluğundadır.
   */
  ayarSemasi?: ModulAyarAlani[];
  /**
   * Platform (ana) ayar şeması (MODULE-STANDARD §1.17 "Modül Platform Ayarları").
   * `ayarSemasi`'nın platform ikizi — super_admin `/admin/moduller/[id]` ekranından
   * düzenler; değerler `module.ayarlar` (jsonb) içinde saklanır. Firma karşılığı
   * olmayan, modül geneli ayarlar içindir (örn. "modül en fazla N firmaya verilebilir").
   */
  platformAyarSemasi?: ModulAyarAlani[];
  /**
   * Kota şeması (MODULE-STANDARD §1.17). Her kota hem platform (tavan) hem firma
   * seviyesinde set edilebilir; efektif = min(firma, platform), null = sınırsız.
   * Pencere takvim-bazlıdır. Enforcement modülün kendi servisinde (core
   * `KotaService` sarmalayıcısı ile). Aşımda operasyonel uyarı üretilir.
   */
  kotaSemasi?: ModulKotaTanimi[];
  /**
   * Modülün dışarı açtığı API'ler (MODULE-STANDARD §1.19 "Modül Dış API'leri").
   * Yoksa modülün dış API'si yok demektir (boş dizi/undefined) — firma-modül
   * detay ekranında "API'ler" sekmesi hiç görünmez. Her ilan, `ModulApiProvider`
   * sözleşmesini uygulayan modülün servisiyle canlı durumla birleştirilir.
   */
  firmaModulApiler?: ModulApiTanimi[];
}

/** Bir modülün tek bir firma-bazlı ayar/limit alanı (admin formu bundan üretilir). */
export interface ModulAyarAlani {
  /** Ayarlar jsonb objesindeki anahtar, örn. "urunLimiti". */
  key: string;
  /** Görünen ad (TR), örn. "Ürün Limiti". */
  ad: string;
  tip: "sayi" | "switch" | "metin";
  /** Değer yoksa uygulanacak varsayılan (örn. sayı için null = sınırsız). */
  varsayilan: number | boolean | string | null;
  aciklama?: string;
  /** tip="sayi" için opsiyonel sınırlar. */
  min?: number;
  max?: number;
}

/**
 * Bir kota tanımı (MODULE-STANDARD §1.17 "Modül Platform Ayarları & Kota").
 * Hem platform (`module.ayarlar.kotalar[key]`) hem firma (`tenant_module.ayarlar.kotalar[key]`)
 * seviyesinde aynı tanım kullanılır; efektif limit = min(firma, platform), null = sınırsız.
 */
export interface ModulKotaTanimi {
  /** Kota anahtarı, örn. "aylikUrunEkleme". */
  key: string;
  /** Görünen ad (TR), örn. "Aylık Ürün Ekleme". */
  ad: string;
  /** Sayım penceresi — takvim-bazlı ("aylik" = bu ay, "yillik" = bu yıl, "toplam" = penceresiz). */
  pencere: "aylik" | "yillik" | "toplam";
  /**
   * Kullanım kaynağı: "sayac" → `audit_log`'ta `action` sayımı (pencere içi, §1.16 deseni);
   * "mevcut" → modülün canlı satır sayısı (stok kotası; core modülün tablosunu bilmez,
   * modül `KotaService`'e callback ile sayımı verir).
   */
  kaynak: "sayac" | "mevcut";
  /** kaynak="sayac" için sayılacak audit action, örn. "qr.urun.olustur". */
  action?: string;
  aciklama?: string;
  /** Kullanım/limit oranı bu değeri geçince bilgi uyarısı üretilir (0..1), örn. 0.9. */
  uyariEsigi?: number;
}

/**
 * Modül Özeti — platform (sistem geneli) sağlayıcı sözleşmesi
 * (MODULE-STANDARD.md "Modül Özeti" bölümü).
 *
 * Her modül isterse bir `ModulOzetProvider` sağlar; core hiçbir modülü isimle
 * bilmez, yalnız bu sözleşme üzerinden çağırır (cross-module gate deseniyle
 * aynı: injection token + self-register).
 */

/** Tek bir istatistik kartı — "şu ne kadar oldu". */
export interface ModulOzetIstatistik {
  /** Overline etiket, örn. "Bugünkü garson çağrısı". */
  etiket: string;
  deger: number | string;
  /** lucide-react ikon adı (DESIGN.md §8.1). */
  ikon?: string;
  /** Semantic renk sinyali — StatCard/Badge tonunu belirler. */
  sinyal?: "notr" | "iyi" | "uyari";
}

/** Tek bir son hareket kaydı — "nerede ne oldu". */
export interface ModulOzetHareket {
  /** ISO zaman damgası. */
  zaman: string;
  baslik: string;
  aciklama?: string;
  /** Hangi firmada olduğu (platform görünümü — "nerede"). */
  firma?: string;
}

export interface ModulOzetDto {
  istatistikler: ModulOzetIstatistik[];
  sonHareketler: ModulOzetHareket[];
}

/**
 * Modülün platform (sistem geneli, agrege) özetini sağlayan sözleşme.
 * Uygulayan modül `prisma.admin` (RLS bypass, salt-okunur) ile agrege sorgu
 * yapar; tenant'a özel veri döndürmez.
 */
export interface ModulOzetProvider {
  /** Manifest id ile birebir eşleşir (örn. "qr", "duyuru"). */
  readonly modulId: string;
  ozet(): Promise<ModulOzetDto>;
}

/**
 * Modül İşlem Günlüğü & Raporları — domain KPI sağlayıcı sözleşmesi
 * (MODULE-STANDARD.md §1.16 "Modül İşlem Günlüğü & Raporları").
 *
 * Zaman-bazlı rapor (günlük/aylık/yıllık) ve işlem günlüğü `audit_log`'tan
 * JENERİKTİR — modül bu sözleşmeyi uygulamasa da otomatik çalışır. Bu sözleşme
 * yalnız **o firmanın o modüldeki güncel-durum domain KPI'larını** ("aktif ürün
 * sayısı" gibi) sağlar — opsiyoneldir; `ModulOzetProvider`'ın firma-ölçekli ikizi.
 */
export interface ModulRaporKpi {
  etiket: string;
  deger: number | string;
  /** lucide-react ikon adı (DESIGN.md §8.1). */
  ikon?: string;
  sinyal?: "notr" | "iyi" | "uyari";
}

export interface ModulRaporProvider {
  /** Manifest id ile birebir eşleşir (örn. "qr", "duyuru"). */
  readonly modulId: string;
  /** O firmanın güncel-durum domain KPI'ları (tenant'a filtreli, salt-okunur). */
  firmaKpi(tenantId: string): Promise<ModulRaporKpi[]>;
}

/**
 * Modül Dış API'leri — süper admin firma-modül API-key/origin yönetim
 * sözleşmesi (MODULE-STANDARD.md §1.19 "Modül Dış API'leri").
 *
 * `ModulRaporProvider`in (§1.16) **birebir ikizi**: modül, dışarı açtığı her
 * API'yi manifestinde **veri** olarak ilan eder (`ModulApiTanimi`) ve bir
 * `ModulApiProvider` implemente eder; core bu sözleşme üzerinden jenerik
 * "API'ler" sekmesini render eder — modülü isimle bilmez (cross-module gate
 * deseniyle aynı: injection token + self-register, bkz. `MODUL_API_PROVIDERS`).
 *
 * **Kilit ilke — veri modülde kalır:** Core, API-key/origin/hash gibi verileri
 * TUTMAZ; yalnız arayüzü ortaklaştırır. Her modül kendi veri modelini
 * (tablosunu) korur — bir modülün "API-key + origin allowlist" modeli, başka
 * bir modülün yarın ihtiyaç duyacağı "OAuth client + scope" veya "webhook
 * secret" modeliyle AYNI olmak zorunda değildir; bu sözleşme yalnız ortak
 * davranışı (durum/üret/yenile/iptal/origin) standartlaştırır.
 */
export interface ModulApiTanimi {
  /** Modül içinde benzersiz API kimliği, örn. "public". */
  id: string;
  /** Görünen ad (TR), örn. "Public Randevu API". */
  ad: string;
  aciklama?: string;
  /** Bu API'nin gerektirdiği iç-özellik/entitlement (varsa), örn. "randevu.public_api.*". */
  capability?: string;
  /** Origin allowlist editörü gösterilsin mi (API-key + origin modeli olmayan API'lerde false/yok). */
  originDestekli?: boolean;
  /** Entegratöre yönelik doküman linki (ops.), örn. OpenAPI. */
  dokumanUrl?: string;
}

/** Bir firmanın bir API'deki canlı anahtar durumu (provider'dan döner). */
export interface ModulApiKeyDurum {
  apiId: string;
  durum: "yok" | "aktif" | "iptal";
  /** Maskelenmiş anahtar (örn. "rk_••••1a2b") — ham anahtar ASLA burada dönmez. */
  maskeliAnahtar?: string | null;
  izinliOriginler?: string[];
  createdAt?: string | null;
  revokedAt?: string | null;
  /** (Ops.) yönetişim — modül sağlarsa dolar; ileride rotasyon/expiry kapısı. */
  sonKullanim?: string | null;
  sonKullanmaTarihi?: string | null;
}

/**
 * Modülün kendi API-key yaşam döngüsünü core'a açan sözleşme. Uygulayan modül
 * kendi tablosunu/servisini korur; bu arayüz yalnız ortak metotları taşır.
 * Ham anahtar yalnız `uret`/`yenile` dönüşünde, **bir kez** görünür.
 *
 * **Audit sorumluluğu — modülde:** `durum` salt-okunur olduğu için audit'i
 * CORE yazar (bkz. `FirmaModulApiService.apiListesi`, `ModulRaporProvider`
 * §1.16 `firmaKpi` bypass-okuma deseniyle aynı). Ama `uret`/`yenile`/`iptal`/
 * `originlerGuncelle` birer YAZMADIR — modül kendi audit'ini
 * `<modül>.<kaynak>.<aksiyon>` formatında YAZMAK ZORUNDADIR (checklist §2.6'nın
 * zaten var olan genel kuralı; core burada TEKRAR loglamaz, çift kayıt olmasın).
 * `actor`/`ip` bu yüzden mutasyon metotlarına geçirilir.
 */
export interface ModulApiProvider {
  /** Manifest id ile birebir eşleşir (örn. "randevu"). */
  readonly modulId: string;
  durum(tenantId: string, apiId: string): Promise<ModulApiKeyDurum>;
  uret(
    tenantId: string,
    apiId: string,
    actor: { userId: string },
    ip: string | null,
  ): Promise<{ apiKey: string }>;
  yenile(
    tenantId: string,
    apiId: string,
    actor: { userId: string },
    ip: string | null,
  ): Promise<{ apiKey: string }>;
  iptal(tenantId: string, apiId: string, actor: { userId: string }, ip: string | null): Promise<void>;
  originlerGuncelle(
    tenantId: string,
    apiId: string,
    izinliOriginler: string[],
    actor: { userId: string },
    ip: string | null,
  ): Promise<void>;
}

/**
 * Modül Nabzı — TENANT ölçekli sağlayıcı sözleşmesi
 * (MODULE-STANDARD.md §1.18 "Modül Ana Sayfası (Hub) & Nabız").
 *
 * `ModulOzetProvider`in (§1.14 — platform geneli) ve `ModulRaporProvider`in
 * (§1.16 — firma-ölçekli ama super_admin ekranı için) **ÜÇÜNCÜ İKİZİ**: bu
 * sözleşme yalnız tenant kullanıcısının KENDİ panelindeki modül ana sayfasını
 * (hub) besler.
 *
 * ⚠️ Kritik fark: §1.14/§1.16 platform görünümü olduğu için `prisma.admin`
 * (RLS bypass) kullanır ve bu yüzden audit'e yazılır. Bu sözleşme tenant'ın
 * kendi verisini okur → **RLS'li istemci** (`prisma.forCurrentTenant()`)
 * zorunludur, `prisma.admin` YASAKTIR; bypass olmadığı için audit'e yazılmaz
 * (sıradan bir tenant okuması — §1.7 yalnız yazma/hassas erişimi loglatır).
 */
export interface ModulNabizIstatistik {
  /** Overline etiket, örn. "Bugünkü garson çağrısı". */
  etiket: string;
  deger: number | string;
  /** lucide-react ikon adı (DESIGN.md §8.1). */
  ikon?: string;
  /** Semantic renk sinyali — StatCard tonunu belirler. */
  sinyal?: "notr" | "iyi" | "uyari";
  /**
   * Bu kartı görebilmek için gereken capability (varsa) — `ModuleSidebarSayfa`
   * ile aynı desen. Üç katmanlı gizleme (§1.4) hub'da da geçerlidir: sunucu
   * yalnız "modül var mı" kapısını tutar (kaba), kart bazlı ince gizleme
   * istemcide `visibleFor()` ile yapılır.
   */
  capability?: string;
  /** İç-özellik entitlement'ı (varsa), örn. "qr.garson_cagri.*". */
  icOzellik?: string;
}

/** Hub'daki opsiyonel "son hareketler" satırı (örn. bugünün randevuları). */
export interface ModulNabizHareket {
  /** ISO zaman damgası. */
  zaman: string;
  baslik: string;
  aciklama?: string;
  /** Tıklanınca gidilecek panel route'u (ops.). */
  yol?: string;
}

export interface ModulNabizDto {
  istatistikler: ModulNabizIstatistik[];
  sonHareketler?: ModulNabizHareket[];
}

/**
 * Modülün tenant (firma paneli) nabzını sağlayan sözleşme.
 *
 * Kısayollar bu DTO'da **yoktur** — hub kısayolları manifest'in
 * `sidebar.sayfalar` listesinden türetilir (capability filtresi bedavaya gelir).
 * Backend'in panel route'larını bilmesine gerek yoktur.
 */
export interface ModulNabizProvider {
  /** Manifest id ile birebir eşleşir (örn. "qr", "duyuru"). */
  readonly modulId: string;
  /** O firmanın nabzı — RLS'li istemci ile, salt-okunur. */
  nabiz(tenantId: string): Promise<ModulNabizDto>;
}
