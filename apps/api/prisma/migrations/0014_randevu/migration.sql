-- 0014_randevu — Randevu modülü (dosyalar/prd-randevu.md v1.9, R0 "Temel & doğrulama").
-- MODULE-STANDARD §1.3, §2.2, §3.3: fail-closed RLS her tabloda (USING + WITH CHECK),
-- join tablosu (randevu_etiket_iliskisi) dahil. Randevu, `hassasAlanlar` ilan eden
-- İLK modül — PII kolonları burada `_sifreli`/`_hmac` konvansiyonuyla tanımlanır
-- (SECURITY.md §13; boot doğrulaması apps/api/src/core/modules/modules-registry.service.ts).
--
-- Sapma notu (R0 checkpoint'te raporlanacak): PRD'nin `randevu_sebep_ceviri` tablo
-- tanımında `tenant_id` yoktu (yalnız `sebep_id`). MODULE-STANDARD §1.3/§2.2 "her
-- tablo tenant_id taşır + fail-closed RLS" kuralı istisnasızdır; PRD'nin kendisi
-- v1.9'da `randevu_etiket_iliskisi` için birebir aynı gerekçeyle bu düzeltmeyi
-- yaptı (Revizyon 1.9 not #2). Aynı düzeltme burada da uygulandı: `tenant_id`
-- denormalize edildi + RLS eklendi.

-- ---------------------------------------------------------------------------
-- 0) btree_gist — EXCLUDE constraint (çakışma önleme) için gerekli.
-- ---------------------------------------------------------------------------

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ---------------------------------------------------------------------------
-- 1) Enum'lar
-- ---------------------------------------------------------------------------

DO $$ BEGIN
  CREATE TYPE "randevu_durum" AS ENUM ('beklemede', 'aktif', 'tamamlandi', 'gelmedi', 'iptal');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "randevu_kaynak" AS ENUM ('panel', 'api');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "randevu_kvkk_tur" AS ENUM ('aydinlatma', 'acik_riza');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "randevu_onay_modu" AS ENUM ('otomatik', 'manuel');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- 2) randevu_ayar — firma başına tek satır
-- ---------------------------------------------------------------------------

CREATE TABLE "randevu_ayar" (
    "id"                      UUID               NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"               UUID               NOT NULL,
    "randevu_suresi_dk"       INTEGER            NOT NULL DEFAULT 30,
    "coklu_calisan_acik"      BOOLEAN            NOT NULL DEFAULT false,
    "onay_modu"               "randevu_onay_modu" NOT NULL DEFAULT 'otomatik',
    "varsayilan_dil"          TEXT               NOT NULL DEFAULT 'tr',
    "spam_penceresi_gun"      INTEGER            NOT NULL DEFAULT 7,
    "randevu_onceden_alma_dk" INTEGER            NOT NULL DEFAULT 0,
    "created_at"              TIMESTAMPTZ(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"              TIMESTAMPTZ(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by"              UUID,

    CONSTRAINT "randevu_ayar_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "randevu_ayar_tenant_id_key" ON "randevu_ayar"("tenant_id");

ALTER TABLE "randevu_ayar"
  ADD CONSTRAINT "randevu_ayar_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "randevu_ayar"
  ADD CONSTRAINT "randevu_ayar_updated_by_fkey"
  FOREIGN KEY ("updated_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "randevu_ayar" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "randevu_ayar" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "randevu_ayar"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 3) randevu_calisma_saati — gün başına ÇOK aralık (öğle arası). UNIQUE(tenant,gun) YOK.
-- ---------------------------------------------------------------------------

CREATE TABLE "randevu_calisma_saati" (
    "id"          UUID           NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"   UUID           NOT NULL,
    "gun"         INTEGER        NOT NULL,
    "baslangic"   TIME(6)        NOT NULL,
    "bitis"       TIME(6)        NOT NULL,
    "created_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "randevu_calisma_saati_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "randevu_calisma_saati_gun_check" CHECK ("gun" BETWEEN 0 AND 6),
    CONSTRAINT "randevu_calisma_saati_bitis_check" CHECK ("bitis" > "baslangic")
);

CREATE INDEX "randevu_calisma_saati_tenant_id_gun_idx" ON "randevu_calisma_saati"("tenant_id", "gun");

ALTER TABLE "randevu_calisma_saati"
  ADD CONSTRAINT "randevu_calisma_saati_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "randevu_calisma_saati" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "randevu_calisma_saati" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "randevu_calisma_saati"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 4) randevu_tatil — özel tatil/izin günleri
-- ---------------------------------------------------------------------------

CREATE TABLE "randevu_tatil" (
    "id"          UUID           NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"   UUID           NOT NULL,
    "tarih"       DATE           NOT NULL,
    "aciklama"    TEXT,
    "created_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by"  UUID,

    CONSTRAINT "randevu_tatil_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "randevu_tatil_tenant_id_tarih_key" ON "randevu_tatil"("tenant_id", "tarih");
CREATE INDEX "randevu_tatil_tenant_id_idx" ON "randevu_tatil"("tenant_id");

ALTER TABLE "randevu_tatil"
  ADD CONSTRAINT "randevu_tatil_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "randevu_tatil"
  ADD CONSTRAINT "randevu_tatil_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "randevu_tatil" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "randevu_tatil" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "randevu_tatil"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 5) randevu_sebep — randevu sebepleri listesi
-- ---------------------------------------------------------------------------

CREATE TABLE "randevu_sebep" (
    "id"              UUID           NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"       UUID           NOT NULL,
    "ad"              TEXT           NOT NULL,
    "sira"            INTEGER        NOT NULL DEFAULT 0,
    "aktif"           BOOLEAN        NOT NULL DEFAULT true,
    "ozel_nitelikli"  BOOLEAN        NOT NULL DEFAULT false,
    "created_at"      TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"      TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by"      UUID,
    "updated_by"      UUID,
    "deleted_at"      TIMESTAMPTZ(6),

    CONSTRAINT "randevu_sebep_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "randevu_sebep_tenant_id_idx" ON "randevu_sebep"("tenant_id");
CREATE INDEX "randevu_sebep_tenant_id_aktif_idx" ON "randevu_sebep"("tenant_id", "aktif");

ALTER TABLE "randevu_sebep"
  ADD CONSTRAINT "randevu_sebep_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "randevu_sebep"
  ADD CONSTRAINT "randevu_sebep_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "randevu_sebep"
  ADD CONSTRAINT "randevu_sebep_updated_by_fkey"
  FOREIGN KEY ("updated_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "randevu_sebep" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "randevu_sebep" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "randevu_sebep"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 6) randevu_sebep_ceviri — v1.7 i18n (tenant_id DENORMALİZE — bkz. dosya başı notu)
-- ---------------------------------------------------------------------------

CREATE TABLE "randevu_sebep_ceviri" (
    "id"          UUID           NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"   UUID           NOT NULL,
    "sebep_id"    UUID           NOT NULL,
    "dil_kodu"    TEXT           NOT NULL,
    "ad"          TEXT           NOT NULL,
    "created_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "randevu_sebep_ceviri_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "randevu_sebep_ceviri_sebep_id_dil_kodu_key" ON "randevu_sebep_ceviri"("sebep_id", "dil_kodu");
CREATE INDEX "randevu_sebep_ceviri_tenant_id_idx" ON "randevu_sebep_ceviri"("tenant_id");

ALTER TABLE "randevu_sebep_ceviri"
  ADD CONSTRAINT "randevu_sebep_ceviri_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "randevu_sebep_ceviri"
  ADD CONSTRAINT "randevu_sebep_ceviri_sebep_id_fkey"
  FOREIGN KEY ("sebep_id") REFERENCES "randevu_sebep"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "randevu_sebep_ceviri" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "randevu_sebep_ceviri" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "randevu_sebep_ceviri"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 7) randevu_calisan — v1.7 çoklu çalışan/hizmet sağlayıcı
-- ---------------------------------------------------------------------------

CREATE TABLE "randevu_calisan" (
    "id"          UUID           NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"   UUID           NOT NULL,
    "ad"          TEXT           NOT NULL,
    "sira"        INTEGER        NOT NULL DEFAULT 0,
    "aktif"       BOOLEAN        NOT NULL DEFAULT true,
    "created_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at"  TIMESTAMPTZ(6),

    CONSTRAINT "randevu_calisan_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "randevu_calisan_tenant_id_aktif_idx" ON "randevu_calisan"("tenant_id", "aktif");

ALTER TABLE "randevu_calisan"
  ADD CONSTRAINT "randevu_calisan_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "randevu_calisan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "randevu_calisan" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "randevu_calisan"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 8) randevu_dil — v1.7 firma çoklu dil desteği
-- ---------------------------------------------------------------------------

CREATE TABLE "randevu_dil" (
    "id"          UUID           NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"   UUID           NOT NULL,
    "dil_kodu"    TEXT           NOT NULL,
    "ad"          TEXT           NOT NULL,
    "aktif"       BOOLEAN        NOT NULL DEFAULT true,
    "varsayilan"  BOOLEAN        NOT NULL DEFAULT false,
    "created_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "randevu_dil_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "randevu_dil_tenant_id_dil_kodu_key" ON "randevu_dil"("tenant_id", "dil_kodu");
CREATE INDEX "randevu_dil_tenant_id_idx" ON "randevu_dil"("tenant_id");
-- (tenant_id) başına tek varsayılan dil.
CREATE UNIQUE INDEX "randevu_dil_tenant_varsayilan_idx" ON "randevu_dil"("tenant_id") WHERE "varsayilan" = true;

ALTER TABLE "randevu_dil"
  ADD CONSTRAINT "randevu_dil_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "randevu_dil" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "randevu_dil" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "randevu_dil"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 9) randevu_etiket — v1.8 randevu etiketleri
-- ---------------------------------------------------------------------------

CREATE TABLE "randevu_etiket" (
    "id"          UUID           NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"   UUID           NOT NULL,
    "ad"          TEXT           NOT NULL,
    "renk"        TEXT,
    "sira"        INTEGER        NOT NULL DEFAULT 0,
    "aktif"       BOOLEAN        NOT NULL DEFAULT true,
    "created_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at"  TIMESTAMPTZ(6),

    CONSTRAINT "randevu_etiket_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "randevu_etiket_tenant_id_aktif_idx" ON "randevu_etiket"("tenant_id", "aktif");

ALTER TABLE "randevu_etiket"
  ADD CONSTRAINT "randevu_etiket_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "randevu_etiket" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "randevu_etiket" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "randevu_etiket"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 10) randevu_kvkk_metin — insert-only sürüm geçmişi (aydınlatma/açık rıza)
--     tenant_id NULL = platform varsayılanı (tenant_dek ile aynı konvansiyon, 0012).
--     RLS: yalnız SELECT/INSERT/UPDATE politikaları — DELETE YOK (app rolüne kapalı).
--     İçerik kolonları BEFORE UPDATE trigger ile kilitlenir (yalnız `yayinda` değişebilir).
-- ---------------------------------------------------------------------------

CREATE TABLE "randevu_kvkk_metin" (
    "id"          UUID               NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"   UUID,
    "tur"         "randevu_kvkk_tur" NOT NULL,
    "versiyon_no" INTEGER            NOT NULL,
    "icerik"      TEXT               NOT NULL,
    "icerik_hash" TEXT               NOT NULL,
    "yayinda"     BOOLEAN            NOT NULL DEFAULT false,
    "dil_kodu"    TEXT               NOT NULL DEFAULT 'tr',
    "created_at"  TIMESTAMPTZ(6)     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by"  UUID,

    CONSTRAINT "randevu_kvkk_metin_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "randevu_kvkk_metin_tenant_tur_dil_yayinda_idx"
  ON "randevu_kvkk_metin"("tenant_id", "tur", "dil_kodu", "yayinda");
CREATE INDEX "randevu_kvkk_metin_tenant_tur_dil_versiyon_idx"
  ON "randevu_kvkk_metin"("tenant_id", "tur", "dil_kodu", "versiyon_no");

ALTER TABLE "randevu_kvkk_metin"
  ADD CONSTRAINT "randevu_kvkk_metin_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "randevu_kvkk_metin"
  ADD CONSTRAINT "randevu_kvkk_metin_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- İçerik değişmezliği — yalnız `yayinda` toggle olabilir (PRD "Değişmezlik & RLS" notu).
CREATE OR REPLACE FUNCTION randevu_kvkk_metin_icerik_kilit() RETURNS trigger AS $$
BEGIN
  IF NEW.icerik      IS DISTINCT FROM OLD.icerik
     OR NEW.icerik_hash IS DISTINCT FROM OLD.icerik_hash
     OR NEW.versiyon_no IS DISTINCT FROM OLD.versiyon_no
     OR NEW.tur         IS DISTINCT FROM OLD.tur
     OR NEW.dil_kodu    IS DISTINCT FROM OLD.dil_kodu
     OR NEW.tenant_id   IS DISTINCT FROM OLD.tenant_id
  THEN
    RAISE EXCEPTION 'randevu_kvkk_metin: icerik/icerik_hash/versiyon_no/tur/dil_kodu/tenant_id UPDATE edilemez (insert-only sürüm geçmişi — yalnız yayinda değişebilir).';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER randevu_kvkk_metin_icerik_kilit_trg
  BEFORE UPDATE ON "randevu_kvkk_metin"
  FOR EACH ROW EXECUTE FUNCTION randevu_kvkk_metin_icerik_kilit();

ALTER TABLE "randevu_kvkk_metin" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "randevu_kvkk_metin" FORCE  ROW LEVEL SECURITY;
CREATE POLICY randevu_kvkk_metin_select ON "randevu_kvkk_metin" FOR SELECT
  USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY randevu_kvkk_metin_insert ON "randevu_kvkk_metin" FOR INSERT
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY randevu_kvkk_metin_update ON "randevu_kvkk_metin" FOR UPDATE
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
-- FOR DELETE politikası YOK → app rolüne DELETE tamamen kapalı (audit_log deseniyle aynı disiplin).

-- ---------------------------------------------------------------------------
-- 11) randevu_api_key — firma public API key (yalnız super_admin yönetir)
-- ---------------------------------------------------------------------------

CREATE TABLE "randevu_api_key" (
    "id"               UUID           NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"        UUID           NOT NULL,
    "api_key_hash"     TEXT           NOT NULL,
    "izinli_originler" TEXT[]         NOT NULL DEFAULT '{}',
    "aktif"            BOOLEAN        NOT NULL DEFAULT true,
    "created_at"       TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by"       UUID,
    "revoked_at"       TIMESTAMPTZ(6),

    CONSTRAINT "randevu_api_key_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "randevu_api_key_tenant_id_key" ON "randevu_api_key"("tenant_id");

ALTER TABLE "randevu_api_key"
  ADD CONSTRAINT "randevu_api_key_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "randevu_api_key"
  ADD CONSTRAINT "randevu_api_key_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "randevu_api_key" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "randevu_api_key" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "randevu_api_key"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 12) randevu — ana tablo. PII 6 alan şifreli (SECURITY.md §13).
-- ---------------------------------------------------------------------------

CREATE TABLE "randevu" (
    "id"                       UUID            NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"                UUID            NOT NULL,
    "kisi_ad_sifreli"          TEXT            NOT NULL,
    "kisi_soyad_sifreli"       TEXT            NOT NULL,
    "kisi_telefon_sifreli"     TEXT            NOT NULL,
    "kisi_telefon_hmac"        TEXT            NOT NULL,
    "randevu_tarih"            DATE            NOT NULL,
    "randevu_saat"             TIME(6)         NOT NULL,
    "randevu_bitis_saat"       TIME(6)         NOT NULL,
    "sebep_id"                 UUID,
    "sebep_ad"                 TEXT,
    "diger_sebep_sifreli"      TEXT,
    "durum"                    "randevu_durum"  NOT NULL DEFAULT 'beklemede',
    "kaynak"                   "randevu_kaynak" NOT NULL,
    "cakismaya_izin"           BOOLEAN         NOT NULL DEFAULT false,
    "teyit_kodu"               TEXT,
    "aydinlatma_onay"          BOOLEAN         NOT NULL DEFAULT false,
    "aydinlatma_onay_tarihi"   TIMESTAMPTZ(6),
    "aydinlatma_metin_id"      UUID,
    "acik_riza_onay"           BOOLEAN,
    "acik_riza_onay_tarihi"    TIMESTAMPTZ(6),
    "acik_riza_metin_id"       UUID,
    "created_by"               UUID,
    "iptal_eden"               UUID,
    "calisan_id"               UUID,
    "not_sifreli"              TEXT,
    "tamamlayan_id"            UUID,
    "tamamlama_tarihi"         TIMESTAMPTZ(6),
    "tamamlama_notu_sifreli"   TEXT,
    "takip_randevu_id"         UUID,
    "iptal_tarihi"             TIMESTAMPTZ(6),
    "created_at"               TIMESTAMPTZ(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"               TIMESTAMPTZ(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at"                TIMESTAMPTZ(6),

    CONSTRAINT "randevu_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "randevu_bitis_saat_check" CHECK ("randevu_bitis_saat" > "randevu_saat")
);

CREATE INDEX "randevu_tenant_id_idx" ON "randevu"("tenant_id");
CREATE INDEX "randevu_tenant_id_randevu_tarih_idx" ON "randevu"("tenant_id", "randevu_tarih");
CREATE INDEX "randevu_tenant_id_kisi_telefon_hmac_idx" ON "randevu"("tenant_id", "kisi_telefon_hmac");
CREATE INDEX "randevu_tenant_id_created_by_idx" ON "randevu"("tenant_id", "created_by");
CREATE INDEX "randevu_tenant_id_durum_idx" ON "randevu"("tenant_id", "durum");
CREATE UNIQUE INDEX "randevu_tenant_id_teyit_kodu_key" ON "randevu"("tenant_id", "teyit_kodu");

ALTER TABLE "randevu"
  ADD CONSTRAINT "randevu_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "randevu"
  ADD CONSTRAINT "randevu_sebep_id_fkey"
  FOREIGN KEY ("sebep_id") REFERENCES "randevu_sebep"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "randevu"
  ADD CONSTRAINT "randevu_calisan_id_fkey"
  FOREIGN KEY ("calisan_id") REFERENCES "randevu_calisan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "randevu"
  ADD CONSTRAINT "randevu_aydinlatma_metin_id_fkey"
  FOREIGN KEY ("aydinlatma_metin_id") REFERENCES "randevu_kvkk_metin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "randevu"
  ADD CONSTRAINT "randevu_acik_riza_metin_id_fkey"
  FOREIGN KEY ("acik_riza_metin_id") REFERENCES "randevu_kvkk_metin"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "randevu"
  ADD CONSTRAINT "randevu_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "randevu"
  ADD CONSTRAINT "randevu_iptal_eden_fkey"
  FOREIGN KEY ("iptal_eden") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "randevu"
  ADD CONSTRAINT "randevu_tamamlayan_id_fkey"
  FOREIGN KEY ("tamamlayan_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- Self-ref: takip randevusu. SET NULL — orijinal randevu (30 gün çöp kutusu job'ıyla)
-- hard-delete edilse bile takip randevusu bloklanmasın (self-referential RESTRICT
-- zinciri istenmiyor).
ALTER TABLE "randevu"
  ADD CONSTRAINT "randevu_takip_randevu_id_fkey"
  FOREIGN KEY ("takip_randevu_id") REFERENCES "randevu"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "randevu" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "randevu" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "randevu"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- Çakışma önleme — gerçek zaman-aralığı çakışması (süre değişse de doğru).
-- Yalnız beklemede/aktif + silinmemiş + bilinçli-çakışma-muafiyeti-olmayan satırlar
-- kapsanır (PRD "Slot müsaitlik semantiği v1.9": beklemede de "dolu" sayılır).
ALTER TABLE "randevu" ADD CONSTRAINT "randevu_slot_cakisma"
  EXCLUDE USING gist (
    "tenant_id" WITH =,
    tsrange(
      ("randevu_tarih" + "randevu_saat"),
      ("randevu_tarih" + "randevu_bitis_saat")
    ) WITH &&
  )
  WHERE ("durum" IN ('beklemede', 'aktif') AND "deleted_at" IS NULL AND "cakismaya_izin" = false);

-- ---------------------------------------------------------------------------
-- 13) randevu_etiket_iliskisi — v1.8 randevu-etiket çoka-çok (join tablosu, RLS dahil)
-- ---------------------------------------------------------------------------

CREATE TABLE "randevu_etiket_iliskisi" (
    "tenant_id"  UUID NOT NULL,
    "randevu_id" UUID NOT NULL,
    "etiket_id"  UUID NOT NULL,

    CONSTRAINT "randevu_etiket_iliskisi_pkey" PRIMARY KEY ("randevu_id", "etiket_id")
);

CREATE INDEX "randevu_etiket_iliskisi_tenant_id_etiket_id_idx"
  ON "randevu_etiket_iliskisi"("tenant_id", "etiket_id");

ALTER TABLE "randevu_etiket_iliskisi"
  ADD CONSTRAINT "randevu_etiket_iliskisi_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "randevu_etiket_iliskisi"
  ADD CONSTRAINT "randevu_etiket_iliskisi_randevu_id_fkey"
  FOREIGN KEY ("randevu_id") REFERENCES "randevu"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "randevu_etiket_iliskisi"
  ADD CONSTRAINT "randevu_etiket_iliskisi_etiket_id_fkey"
  FOREIGN KEY ("etiket_id") REFERENCES "randevu_etiket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "randevu_etiket_iliskisi" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "randevu_etiket_iliskisi" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "randevu_etiket_iliskisi"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 14) GRANT — bypass rolüne yeni tablolar açılır (0002_rls/0009 deseniyle uyumlu).
-- ---------------------------------------------------------------------------

GRANT ALL ON TABLE "randevu_ayar"              TO kodbox_admin;
GRANT ALL ON TABLE "randevu_calisma_saati"     TO kodbox_admin;
GRANT ALL ON TABLE "randevu_tatil"             TO kodbox_admin;
GRANT ALL ON TABLE "randevu_sebep"             TO kodbox_admin;
GRANT ALL ON TABLE "randevu_sebep_ceviri"      TO kodbox_admin;
GRANT ALL ON TABLE "randevu_calisan"           TO kodbox_admin;
GRANT ALL ON TABLE "randevu_dil"               TO kodbox_admin;
GRANT ALL ON TABLE "randevu_etiket"            TO kodbox_admin;
GRANT ALL ON TABLE "randevu_kvkk_metin"        TO kodbox_admin;
GRANT ALL ON TABLE "randevu_api_key"           TO kodbox_admin;
GRANT ALL ON TABLE "randevu"                   TO kodbox_admin;
GRANT ALL ON TABLE "randevu_etiket_iliskisi"   TO kodbox_admin;
