-- 0003_modules — Modül tabloları: qr_kategori, qr_urun, qr_masa, qr_garson_cagri, duyuru.
-- Yeni enum'lar: urun_durum, duyuru_durum, cagri_durum (SCHEMA.md §0.3).
-- Her tabloda: ENABLE+FORCE RLS + fail-closed politika (NULLIF deseni, 0002_rls ile birebir).
-- Rezerve sözcük "user" çift tırnaklı (SCHEMA.md §0.0).
-- FK: tenant_id → tenant(id); kategori_id → qr_kategori(id); masa_id → qr_masa(id);
--     handled_by → "user"(id); created_by/updated_by → "user"(id) (ON DELETE RESTRICT —
--     kullanıcılar soft-delete ile silinir, FK hiçbir zaman ihlal edilmez; SET NULL değil,
--     SCHEMA.md §0.1).
-- qr_garson_cagri: created_by/updated_by YOK; yalnız created_at + handled_at (SCHEMA §4.4).
-- GRANT ALL → kodbox_admin (bypass rolü için).

-- ---------------------------------------------------------------------------
-- 1) Enum'lar
-- ---------------------------------------------------------------------------

CREATE TYPE "urun_durum"   AS ENUM ('gorunur', 'tukendi', 'gizli');
CREATE TYPE "duyuru_durum" AS ENUM ('aktif', 'taslak');
CREATE TYPE "cagri_durum"  AS ENUM ('yeni', 'ilgilenildi');

-- ---------------------------------------------------------------------------
-- 2) qr_kategori (SCHEMA.md §4.1)
-- ---------------------------------------------------------------------------

CREATE TABLE "qr_kategori" (
    "id"         UUID             NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"  UUID             NOT NULL,
    "ad"         TEXT             NOT NULL,
    "sira"       INTEGER          NOT NULL DEFAULT 0,
    "gorunur"    BOOLEAN          NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "qr_kategori_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "qr_kategori_tenant_id_idx"      ON "qr_kategori"("tenant_id");
CREATE INDEX "qr_kategori_tenant_id_sira_idx" ON "qr_kategori"("tenant_id", "sira");

ALTER TABLE "qr_kategori"
  ADD CONSTRAINT "qr_kategori_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "qr_kategori"
  ADD CONSTRAINT "qr_kategori_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "qr_kategori"
  ADD CONSTRAINT "qr_kategori_updated_by_fkey"
  FOREIGN KEY ("updated_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "qr_kategori" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "qr_kategori" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "qr_kategori"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 3) qr_urun (SCHEMA.md §4.2)
-- ---------------------------------------------------------------------------

CREATE TABLE "qr_urun" (
    "id"          UUID             NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"   UUID             NOT NULL,
    "kategori_id" UUID             NOT NULL,
    "ad"          TEXT             NOT NULL,
    "aciklama"    TEXT,
    "fiyat"       NUMERIC(10, 2)   NOT NULL,
    "gorsel_url"  TEXT,
    "durum"       "urun_durum"     NOT NULL DEFAULT 'gorunur',
    "sira"        INTEGER          NOT NULL DEFAULT 0,
    "created_at"  TIMESTAMPTZ(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"  TIMESTAMPTZ(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by"  UUID,
    "updated_by"  UUID,
    "deleted_at"  TIMESTAMPTZ(6),

    CONSTRAINT "qr_urun_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "qr_urun_tenant_id_idx"       ON "qr_urun"("tenant_id");
CREATE INDEX "qr_urun_kategori_id_idx"     ON "qr_urun"("kategori_id");
CREATE INDEX "qr_urun_tenant_id_durum_idx" ON "qr_urun"("tenant_id", "durum");

ALTER TABLE "qr_urun"
  ADD CONSTRAINT "qr_urun_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "qr_urun"
  ADD CONSTRAINT "qr_urun_kategori_id_fkey"
  FOREIGN KEY ("kategori_id") REFERENCES "qr_kategori"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "qr_urun"
  ADD CONSTRAINT "qr_urun_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "qr_urun"
  ADD CONSTRAINT "qr_urun_updated_by_fkey"
  FOREIGN KEY ("updated_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "qr_urun" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "qr_urun" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "qr_urun"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 4) qr_masa (SCHEMA.md §4.3)
-- ---------------------------------------------------------------------------

CREATE TABLE "qr_masa" (
    "id"         UUID             NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"  UUID             NOT NULL,
    "ad"         TEXT             NOT NULL,
    "masa_kodu"  TEXT             NOT NULL,
    "created_at" TIMESTAMPTZ(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "qr_masa_pkey" PRIMARY KEY ("id")
);

-- Benzersiz: (tenant_id, masa_kodu) — masa_kodu immutable/stabil (SCHEMA §4.3).
CREATE UNIQUE INDEX "qr_masa_tenant_id_masa_kodu_key" ON "qr_masa"("tenant_id", "masa_kodu");
CREATE INDEX "qr_masa_tenant_id_idx" ON "qr_masa"("tenant_id");

ALTER TABLE "qr_masa"
  ADD CONSTRAINT "qr_masa_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "qr_masa"
  ADD CONSTRAINT "qr_masa_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "qr_masa"
  ADD CONSTRAINT "qr_masa_updated_by_fkey"
  FOREIGN KEY ("updated_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "qr_masa" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "qr_masa" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "qr_masa"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 5) qr_garson_cagri (SCHEMA.md §4.4)
-- created_by/updated_by YOK; yalnız created_at + handled_at.
-- ---------------------------------------------------------------------------

CREATE TABLE "qr_garson_cagri" (
    "id"         UUID             NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"  UUID             NOT NULL,
    "masa_id"    UUID             NOT NULL,
    "durum"      "cagri_durum"    NOT NULL DEFAULT 'yeni',
    "handled_by" UUID,
    "created_at" TIMESTAMPTZ(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "handled_at" TIMESTAMPTZ(6),

    CONSTRAINT "qr_garson_cagri_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "qr_garson_cagri_tenant_id_idx"       ON "qr_garson_cagri"("tenant_id");
CREATE INDEX "qr_garson_cagri_tenant_id_durum_idx" ON "qr_garson_cagri"("tenant_id", "durum");

ALTER TABLE "qr_garson_cagri"
  ADD CONSTRAINT "qr_garson_cagri_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "qr_garson_cagri"
  ADD CONSTRAINT "qr_garson_cagri_masa_id_fkey"
  FOREIGN KEY ("masa_id") REFERENCES "qr_masa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "qr_garson_cagri"
  ADD CONSTRAINT "qr_garson_cagri_handled_by_fkey"
  FOREIGN KEY ("handled_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "qr_garson_cagri" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "qr_garson_cagri" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "qr_garson_cagri"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 6) duyuru (SCHEMA.md §5.1)
-- ---------------------------------------------------------------------------

CREATE TABLE "duyuru" (
    "id"         UUID             NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"  UUID             NOT NULL,
    "baslik"     TEXT             NOT NULL,
    "icerik"     TEXT,
    "durum"      "duyuru_durum"   NOT NULL DEFAULT 'taslak',
    "created_at" TIMESTAMPTZ(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "updated_by" UUID,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "duyuru_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "duyuru_tenant_id_idx"       ON "duyuru"("tenant_id");
CREATE INDEX "duyuru_tenant_id_durum_idx" ON "duyuru"("tenant_id", "durum");

ALTER TABLE "duyuru"
  ADD CONSTRAINT "duyuru_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "duyuru"
  ADD CONSTRAINT "duyuru_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "duyuru"
  ADD CONSTRAINT "duyuru_updated_by_fkey"
  FOREIGN KEY ("updated_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "duyuru" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "duyuru" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "duyuru"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 7) GRANT — bypass rolüne yeni tablolar açılır (0002_rls deseniyle uyumlu).
--    0002_rls'deki "GRANT ALL ON ALL TABLES" yalnız o anki tabloları kapsar;
--    sonraki tablolar için açıkça tekrar grant gerekir.
-- ---------------------------------------------------------------------------

GRANT ALL ON TABLE "qr_kategori"     TO kodbox_admin;
GRANT ALL ON TABLE "qr_urun"         TO kodbox_admin;
GRANT ALL ON TABLE "qr_masa"         TO kodbox_admin;
GRANT ALL ON TABLE "qr_garson_cagri" TO kodbox_admin;
GRANT ALL ON TABLE "duyuru"          TO kodbox_admin;
