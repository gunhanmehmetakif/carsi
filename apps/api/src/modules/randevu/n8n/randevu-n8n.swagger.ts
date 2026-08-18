/**
 * RandevuN8nController — OpenAPI şema/örnek sabitleri (Swagger decorator'ları için).
 *
 * NEDEN: n8n uçları doğrulamayı `ZodValidationPipe` ile yapar; Swagger bunları otomatik
 * göremez → OpenAPI spec'inde query/gövde parametreleri ve yanıt şemaları BOŞ kalır ve
 * `/admin/api-dokumanlari/randevu-n8n` sayfası (ve indirilen Markdown + dış openapi JSON)
 * eksik çıkar. Bu dosyadaki `@ApiQuery/@ApiBody/@ApiResponse` girdileri o boşluğu doldurur.
 *
 * KAYNAK DOĞRULUK: `dto/randevu-n8n.dto.ts` (zod) + `randevu.service.ts` (dönüş şekilleri).
 * Buradaki şemalar o zod şemalarının Swagger karşılığıdır — **zod değişirse burası da
 * güncellenmeli** (bilinçli, sınırlı drift). Yanıt örneklerinde değerler illüstratif, alan
 * adları/tipleri kod-birebirdir. Yanıtlar gerçek `{ data: … }` zarfıyla gösterilir.
 */
import type { ApiBodyOptions, ApiQueryOptions, ApiResponseOptions } from "@nestjs/swagger";

const TELEFON_DESC =
  "Çağıran numara — esnek giriş (`+90…` E.164, `05xx…`, `5xx…`; sunucu normalize eder). K1 uçlarında yetkili personel listesinde olmalı.";

/** `{ data: … }` zarflı tek örnekli application/json içeriği üretir. */
function json(value: unknown): ApiResponseOptions["content"] {
  return { "application/json": { examples: { ornek: { value } } } };
}

// ── Query parametre sabitleri ────────────────────────────────────────────────
export const Q_TALEP_EDEN: ApiQueryOptions = {
  name: "talepEdenTelefon", required: true, schema: { type: "string" },
  example: "+905551112233", description: TELEFON_DESC,
};
export const Q_DIL: ApiQueryOptions = {
  name: "dil", required: false, schema: { type: "string", enum: ["tr", "en", "ar"] },
  example: "tr", description: "İçerik dili; verilmezse firma varsayılanı.",
};
export const Q_TARIH: ApiQueryOptions = {
  name: "tarih", required: true, schema: { type: "string" },
  example: "2026-08-20", description: "`YYYY-MM-DD` — boş saatleri istenen gün.",
};
export const Q_TARIH_BLOK: ApiQueryOptions = {
  name: "tarih", required: true, schema: { type: "string" },
  example: "2026-08-29", description: "`YYYY-MM-DD` — bloğu kaldırılacak gün.",
};
export const Q_DETAY: ApiQueryOptions = {
  name: "detay", required: false, schema: { type: "boolean" },
  example: false, description: "`true` → zaman serisi + dağılımlar ekler.",
};
// Rapor + ara ortak tarih penceresi (ara'da tip=tarih/isim için zorunlu — bkz. uç açıklaması).
export const Q_BASLANGIC: ApiQueryOptions = {
  name: "baslangic", required: false, schema: { type: "string" },
  example: "2026-08-01", description: "`YYYY-MM-DD` — aralık başı.",
};
export const Q_BITIS: ApiQueryOptions = {
  name: "bitis", required: false, schema: { type: "string" },
  example: "2026-08-31", description: "`YYYY-MM-DD` — aralık sonu.",
};
// ara'ya özel
export const Q_TIP: ApiQueryOptions = {
  name: "tip", required: true, schema: { type: "string", enum: ["tarih", "telefon", "isim"] },
  example: "telefon",
  description: "Arama modu. `tarih` → baslangic+bitis; `telefon` → telefon; `isim` → q + baslangic+bitis.",
};
export const Q_ARA_TELEFON: ApiQueryOptions = {
  name: "telefon", required: false, schema: { type: "string" },
  example: "+905327778899", description: "`tip=telefon`'da zorunlu (esnek → E.164).",
};
export const Q_Q: ApiQueryOptions = {
  name: "q", required: false, schema: { type: "string" },
  example: "Ayşe", description: "`tip=isim`'de zorunlu; TR-duyarsız ad/soyad substring (≤100).",
};
export const Q_DURUM: ApiQueryOptions = {
  name: "durum", required: false,
  schema: { type: "string", enum: ["beklemede", "aktif", "tamamlandi", "gelmedi", "iptal"] },
  example: "aktif", description: "Opsiyonel durum filtresi.",
};
export const Q_SAYFA: ApiQueryOptions = {
  name: "sayfa", required: false, schema: { type: "integer", minimum: 1 },
  example: 1, description: "Sayfa no (≥1, varsayılan 1).",
};
export const Q_ADET: ApiQueryOptions = {
  name: "adet", required: false, schema: { type: "integer", minimum: 1, maximum: 100 },
  example: 20, description: "Sayfa boyutu (1–100, varsayılan 20).",
};

// ── Gövde şemaları ───────────────────────────────────────────────────────────
export const BODY_YETKI: ApiBodyOptions = {
  required: true,
  schema: {
    type: "object", required: ["telefon"],
    properties: { telefon: { type: "string", description: "Kontrol edilecek numara (esnek → E.164)." } },
  },
  examples: { ornek: { value: { telefon: "+905321234567" } } },
};

export const BODY_OLUSTUR: ApiBodyOptions = {
  required: true,
  schema: {
    type: "object",
    required: ["talepEdenTelefon", "ad", "soyad", "telefon", "tarih", "saat", "aydinlatmaOnay", "aydinlatmaMetinId"],
    properties: {
      talepEdenTelefon: { type: "string", description: `${TELEFON_DESC} (K1: yetkili)` },
      ad: { type: "string", description: "Müşteri adı (1–100, PII)." },
      soyad: { type: "string", description: "Müşteri soyadı (1–100, PII)." },
      telefon: { type: "string", description: "Müşterinin numarası (esnek → E.164, PII)." },
      sebepId: { type: "string", nullable: true, description: "`/sebepler` id. `sebepId` VEYA `digerSebep` zorunlu." },
      digerSebep: { type: "string", nullable: true, description: "Serbest sebep metni (≤500; sebepId yoksa)." },
      tarih: { type: "string", description: "`YYYY-MM-DD` (gelecek). `/musait-gunler`'den." },
      saat: { type: "string", description: "`HH:mm`. `/musait-saatler`'den." },
      calisanId: { type: "string", nullable: true, description: "`/calisanlar` id (çoklu çalışan açıksa)." },
      not: { type: "string", nullable: true, description: "Serbest not (≤500, PII)." },
      dil: { type: "string", enum: ["tr", "en", "ar"], description: "Opsiyonel; firma varsayılanı." },
      etiketIdler: { type: "array", items: { type: "string" }, description: "uuid[] (≤20)." },
      aydinlatmaOnay: { type: "boolean", description: "`true` olmalı (yoksa `AYDINLATMA_ONAY_YOK`)." },
      aydinlatmaMetinId: { type: "string", description: "`/kvkk-metin` → `aydinlatma.id`." },
      acikRizaOnay: { type: "boolean", description: "Seçilen sebep `ozelNitelikli` ise `true` zorunlu." },
      acikRizaMetinId: { type: "string", nullable: true, description: "`/kvkk-metin` → `acikRiza.id` (ozelNitelikli sebepte)." },
    },
  },
  examples: {
    ornek: {
      value: {
        talepEdenTelefon: "+905551112233", ad: "Ayşe", soyad: "Yılmaz", telefon: "+905327778899",
        sebepId: "6f1a2b3c-0000-0000-0000-000000000000", tarih: "2026-08-20", saat: "14:30",
        aydinlatmaOnay: true, aydinlatmaMetinId: "a1b2c3d4-0000-0000-0000-000000000000",
      },
    },
  },
};

export const BODY_IPTAL: ApiBodyOptions = {
  required: true,
  schema: {
    type: "object", required: ["talepEdenTelefon"],
    properties: {
      talepEdenTelefon: { type: "string", description: `${TELEFON_DESC} (K1: yetkili)` },
      id: { type: "string", description: "Hedef randevu id (`/ara` sonucu). `id` VEYA `telefon`+`tarih`." },
      telefon: { type: "string", description: "Müşteri numarası (telefon+tarih hedeflemesinde)." },
      tarih: { type: "string", description: "`YYYY-MM-DD` (telefon ile birlikte)." },
    },
  },
  examples: {
    idIle: { summary: "id ile", value: { talepEdenTelefon: "+905551112233", id: "c3d4e5f6-0000-0000-0000-000000000000" } },
    telefonTarih: { summary: "telefon+tarih ile", value: { talepEdenTelefon: "+905551112233", telefon: "+905327778899", tarih: "2026-08-20" } },
  },
};

export const BODY_GUN_BLOKLA: ApiBodyOptions = {
  required: true,
  schema: {
    type: "object", required: ["talepEdenTelefon", "tarih"],
    properties: {
      talepEdenTelefon: { type: "string", description: `${TELEFON_DESC} (K1: yetkili)` },
      tarih: { type: "string", description: "`YYYY-MM-DD` — bloklanacak gün." },
      aciklama: { type: "string", nullable: true, description: "Tatil açıklaması (≤200)." },
      iptalEt: { type: "boolean", description: "`true` → o günün randevularını iptal et (varsayılan `false`)." },
    },
  },
  examples: { ornek: { value: { talepEdenTelefon: "+905551112233", tarih: "2026-08-29", aciklama: "29 Ekim", iptalEt: false } } },
};

// ── Başarı yanıtları (data zarflı örnekler) ──────────────────────────────────
export const RESP_YETKI: ApiResponseOptions = {
  status: 200, description: "Numaranın yetkili olup olmadığı (+ ad).",
  content: json({ data: { yetkili: true, ad: "Dr. Ayşe" } }),
};
export const RESP_OLUSTUR: ApiResponseOptions = {
  status: 201, description: "Oluşan randevu (durum onay moduna göre).",
  content: json({ data: { id: "c3d4e5f6-…", durum: "aktif", teyitKodu: "9f86d081ec7c…" } }),
};
export const RESP_IPTAL: ApiResponseOptions = {
  status: 200, description: "İptal edilen randevu.",
  content: json({ data: { id: "c3d4e5f6-…", durum: "iptal" } }),
};
export const RESP_ARA: ApiResponseOptions = {
  status: 200, description: "Eşleşen randevular (PII çözülü) + sayfalama.",
  content: json({
    data: {
      toplam: 2, sayfa: 1, adet: 20,
      randevular: [
        {
          id: "c3d4e5f6-…", ad: "Ayşe", soyad: "Yılmaz", telefon: "+905327778899",
          tarih: "2026-08-20", saat: "14:30", sebepAd: "Muayene", durum: "aktif",
          kaynak: "n8n", calisanAd: "Dr. Ayşe",
        },
      ],
    },
  }),
};
export const RESP_GUN_BLOKLA: ApiResponseOptions = {
  status: 200, description: "Gün bloklandı + o günün randevuları (iptalEt=false ise dokunulmaz).",
  content: json({
    data: {
      tarih: "2026-08-29", bloklandi: true,
      etkilenenRandevular: [
        { id: "…", saat: "14:30", ad: "Ayşe", soyad: "Yılmaz", telefon: "+905327778899", sebepAd: "Muayene", durum: "aktif" },
      ],
      iptalEdilenSayisi: null,
    },
  }),
};
export const RESP_GUN_BLOK_KALDIR: ApiResponseOptions = {
  status: 200, description: "Gün bloğu kaldırıldı.",
  content: json({ data: { tarih: "2026-08-29", bloklandi: false } }),
};
export const RESP_RAPOR: ApiResponseOptions = {
  status: 200, description: "KPI özeti (`detay=true` ile zaman serisi + dağılımlar).",
  content: json({
    data: {
      donem: { baslangic: "2026-07-20", bitis: "2026-08-18" },
      kpi: { toplam: 42, tamamlanan: 30, gelmedi: 4, iptal: 5, noShowOrani: 0.095 },
    },
  }),
};
export const RESP_MUSAIT_GUNLER: ApiResponseOptions = {
  status: 200, description: "Önümüzdeki 30 günde boş dilimi olan günler.",
  content: json({ data: { gunler: ["2026-08-19", "2026-08-20"] } }),
};
export const RESP_MUSAIT_SAATLER: ApiResponseOptions = {
  status: 200, description: "Verilen tarihteki boş saat dilimleri.",
  content: json({ data: { tarih: "2026-08-20", saatler: ["09:00", "09:30", "14:30"] } }),
};
export const RESP_SEBEPLER: ApiResponseOptions = {
  status: 200, description: "Aktif sebepler (dizi). `ozelNitelikli` → oluşturmada açık rıza gerekir.",
  content: json({ data: [{ id: "6f1a…", ad: "Muayene", ozelNitelikli: false }] }),
};
export const RESP_CALISANLAR: ApiResponseOptions = {
  status: 200, description: "Aktif çalışanlar (dizi). Çoklu çalışan kapalıysa boş `[]`.",
  content: json({ data: [{ id: "…", ad: "Dr. Ayşe" }] }),
};
export const RESP_DILLER: ApiResponseOptions = {
  status: 200, description: "Firmanın aktif dilleri (varsayılan önce).",
  content: json({ data: [{ dilKodu: "tr", ad: "Türkçe", varsayilan: true }] }),
};
export const RESP_KVKK: ApiResponseOptions = {
  status: 200, description: "Aydınlatma + açık rıza metinleri (yayında yoksa `null`).",
  content: json({
    data: {
      aydinlatma: { id: "a1b2…", versiyonNo: 3, hash: "…", kaynak: "firma", dilKodu: "tr", icerik: "…metin…" },
      acikRiza: { id: "b2c3…", versiyonNo: 1, hash: "…", kaynak: "platform", dilKodu: "tr", icerik: "…metin…" },
    },
  }),
};
