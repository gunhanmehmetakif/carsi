-- 0009_musteri_bulma — Müşteri Bulma modülü (SerpAPI Google Maps lead arama)
-- MODULE-STANDARD §1.3, §2.2, §3.3: fail-closed RLS her tabloda (USING + WITH CHECK).

-- ---------------------------------------------------------------------------
-- 1) arama_durum enum
-- ---------------------------------------------------------------------------

DO $$ BEGIN
  CREATE TYPE "arama_durum" AS ENUM ('bekliyor', 'calisiyor', 'tamamlandi', 'hata');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- 2) musteri_bulma_arama
-- ---------------------------------------------------------------------------

CREATE TABLE "musteri_bulma_arama" (
    "id"           UUID             NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"    UUID             NOT NULL,
    "sektor"       TEXT             NOT NULL,
    "il"           TEXT             NOT NULL,
    "ilce"         TEXT             NOT NULL,
    "lat"          NUMERIC(9, 6)    NOT NULL,
    "lng"          NUMERIC(9, 6)    NOT NULL,
    "yaricap"      TEXT             NOT NULL,
    "zoom"         INTEGER          NOT NULL,
    "durum"        "arama_durum"    NOT NULL DEFAULT 'bekliyor',
    "sonuc_sayisi" INTEGER          NOT NULL DEFAULT 0,
    "hata_mesaji"  TEXT,
    "created_at"   TIMESTAMPTZ(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"   TIMESTAMPTZ(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by"   UUID,
    "updated_by"   UUID,
    "deleted_at"   TIMESTAMPTZ(6),

    CONSTRAINT "musteri_bulma_arama_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "musteri_bulma_arama_tenant_id_idx"            ON "musteri_bulma_arama"("tenant_id");
CREATE INDEX "musteri_bulma_arama_tenant_id_durum_idx"      ON "musteri_bulma_arama"("tenant_id", "durum");
CREATE INDEX "musteri_bulma_arama_tenant_id_created_at_idx" ON "musteri_bulma_arama"("tenant_id", "created_at");

ALTER TABLE "musteri_bulma_arama"
  ADD CONSTRAINT "musteri_bulma_arama_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "musteri_bulma_arama"
  ADD CONSTRAINT "musteri_bulma_arama_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "musteri_bulma_arama"
  ADD CONSTRAINT "musteri_bulma_arama_updated_by_fkey"
  FOREIGN KEY ("updated_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "musteri_bulma_arama" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "musteri_bulma_arama" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "musteri_bulma_arama"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 3) musteri_bulma_sonuc — arama_id CASCADE (arama hard-delete edilirse, yalnız
--    30 gün çöp kutusu job'ı hard delete yapar; soft delete günlük akışta arama_id'ye dokunmaz)
-- ---------------------------------------------------------------------------

CREATE TABLE "musteri_bulma_sonuc" (
    "id"           UUID             NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"    UUID             NOT NULL,
    "arama_id"     UUID             NOT NULL,
    "isim"         TEXT             NOT NULL,
    "telefon"      TEXT,
    "adres"        TEXT,
    "website"      TEXT,
    "rating"       NUMERIC(2, 1),
    "yorum_sayisi" INTEGER,
    "gps"          TEXT,
    "veri"         JSONB,
    "created_at"   TIMESTAMPTZ(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "musteri_bulma_sonuc_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "musteri_bulma_sonuc_tenant_id_idx" ON "musteri_bulma_sonuc"("tenant_id");
CREATE INDEX "musteri_bulma_sonuc_arama_id_idx"  ON "musteri_bulma_sonuc"("arama_id");

ALTER TABLE "musteri_bulma_sonuc"
  ADD CONSTRAINT "musteri_bulma_sonuc_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "musteri_bulma_sonuc"
  ADD CONSTRAINT "musteri_bulma_sonuc_arama_id_fkey"
  FOREIGN KEY ("arama_id") REFERENCES "musteri_bulma_arama"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "musteri_bulma_sonuc" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "musteri_bulma_sonuc" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "musteri_bulma_sonuc"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 4) GRANT — bypass rolüne yeni tablolar açılır (0002_rls/0003_modules deseniyle uyumlu).
-- ---------------------------------------------------------------------------

GRANT ALL ON TABLE "musteri_bulma_arama" TO kodbox_admin;
GRANT ALL ON TABLE "musteri_bulma_sonuc" TO kodbox_admin;
