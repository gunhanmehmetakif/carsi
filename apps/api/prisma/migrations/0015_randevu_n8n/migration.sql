-- 0015_randevu_n8n — Randevu modülü n8n/otomasyon API yüzeyi (dosyalar/prd-randevu-n8n.md, N0).
-- İki yeni tablo (randevu_n8n_key, randevu_yetkili_telefon) + randevu_kaynak enum'a 'n8n'.
-- MODULE-STANDARD §1.3/§2.2/§3.3: fail-closed RLS her tabloda (USING + WITH CHECK).
-- randevu_yetkili_telefon PII taşır → `_sifreli`/`_hmac` konvansiyonu (SECURITY.md §13;
-- boot doğrulaması modules-registry.service.ts hassasAlanlar'a karşı çalışır).

-- ---------------------------------------------------------------------------
-- 1) Enum genişletme — randevu_kaynak'a 'n8n' (prd-randevu-n8n.md §4.1)
-- ---------------------------------------------------------------------------
-- ADD VALUE aynı transaction'da KULLANILMAZ (yalnız eklenir) → PG 12+ güvenli.

ALTER TYPE "randevu_kaynak" ADD VALUE IF NOT EXISTS 'n8n';

-- ---------------------------------------------------------------------------
-- 2) randevu_n8n_key — firma n8n API key (yalnız super_admin yönetir; §4.2)
--    randevu_api_key ikizi; tek fark: izinli_originler yerine izinli_ipler.
-- ---------------------------------------------------------------------------

CREATE TABLE "randevu_n8n_key" (
    "id"           UUID           NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"    UUID           NOT NULL,
    "api_key_hash" TEXT           NOT NULL,
    "izinli_ipler" TEXT[]         NOT NULL DEFAULT '{}',
    "aktif"        BOOLEAN        NOT NULL DEFAULT true,
    "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by"   UUID,
    "revoked_at"   TIMESTAMPTZ(6),

    CONSTRAINT "randevu_n8n_key_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "randevu_n8n_key_tenant_id_key" ON "randevu_n8n_key"("tenant_id");
CREATE INDEX "randevu_n8n_key_api_key_hash_idx" ON "randevu_n8n_key"("api_key_hash");

ALTER TABLE "randevu_n8n_key"
  ADD CONSTRAINT "randevu_n8n_key_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "randevu_n8n_key"
  ADD CONSTRAINT "randevu_n8n_key_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "randevu_n8n_key" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "randevu_n8n_key" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "randevu_n8n_key"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 3) randevu_yetkili_telefon — firma yetkili personel numaraları (§4.3)
--    PII: telefon_sifreli + telefon_hmac (randevu.kisi_telefon ile aynı yol).
-- ---------------------------------------------------------------------------

CREATE TABLE "randevu_yetkili_telefon" (
    "id"              UUID           NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"       UUID           NOT NULL,
    "telefon_sifreli" TEXT           NOT NULL,
    "telefon_hmac"    TEXT           NOT NULL,
    "ad"              TEXT,
    "aktif"           BOOLEAN        NOT NULL DEFAULT true,
    "created_at"      TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"      TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by"      UUID,
    "updated_by"      UUID,
    "deleted_at"      TIMESTAMPTZ(6),

    CONSTRAINT "randevu_yetkili_telefon_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "randevu_yetkili_telefon_tenant_hmac_idx"
  ON "randevu_yetkili_telefon"("tenant_id", "telefon_hmac");

-- Aynı numara iki kez eklenemez (soft-delete edilenler hariç) — partial unique (§4.3).
CREATE UNIQUE INDEX "randevu_yetkili_telefon_tenant_hmac_uq"
  ON "randevu_yetkili_telefon"("tenant_id", "telefon_hmac")
  WHERE "deleted_at" IS NULL;

ALTER TABLE "randevu_yetkili_telefon"
  ADD CONSTRAINT "randevu_yetkili_telefon_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "randevu_yetkili_telefon"
  ADD CONSTRAINT "randevu_yetkili_telefon_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "randevu_yetkili_telefon"
  ADD CONSTRAINT "randevu_yetkili_telefon_updated_by_fkey"
  FOREIGN KEY ("updated_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "randevu_yetkili_telefon" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "randevu_yetkili_telefon" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "randevu_yetkili_telefon"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 4) GRANT — bypass rolüne (kodbox_admin) yeni tablolar açılır (0014 deseni).
-- ---------------------------------------------------------------------------

GRANT ALL ON TABLE "randevu_n8n_key"           TO kodbox_admin;
GRANT ALL ON TABLE "randevu_yetkili_telefon"   TO kodbox_admin;
