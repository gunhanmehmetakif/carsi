-- ============================================================================
-- QR Menü modülü — Fail-Closed RLS Politikaları (SCHEMA.md §4, §0.2)
-- MODULE-STANDARD §1.3, §2.2 checklist zorunlu adımları.
--
-- Bu migration Prisma migration'larından SONRA çalıştırılır.
-- Tablolar schema.prisma'dan Prisma migration ile oluşturulur;
-- bu dosya yalnız RLS politikalarını ekler.
--
-- Rezerve sözcük notu (SCHEMA.md §0.0): "user" ve "grant" raw SQL'de çift tırnaklı.
-- ============================================================================

-- ─────────────────────────────────────────────────────────────────────────────
-- ENUM'lar (Prisma migration'da yoksa buraya dahil edilmeli)
-- Prisma schema.prisma içinde tanımlıysa zaten oluşturulmuştur.
-- ─────────────────────────────────────────────────────────────────────────────
DO $$ BEGIN
  CREATE TYPE urun_durum AS ENUM ('gorunur', 'tukendi', 'gizli');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE duyuru_durum AS ENUM ('aktif', 'taslak');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE cagri_durum AS ENUM ('yeni', 'ilgilenildi');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- qr_kategori — fail-closed RLS
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE qr_kategori ENABLE ROW LEVEL SECURITY;
ALTER TABLE qr_kategori FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON qr_kategori;
CREATE POLICY tenant_isolation ON qr_kategori
  USING      (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);

-- ─────────────────────────────────────────────────────────────────────────────
-- qr_urun — fail-closed RLS + public okuma politikası
--
-- Authenticated erişim: standart tenant_isolation politikası.
-- Public/misafir erişim: durum IN ('gorunur','tukendi') (tükendi silik gösterilir;
--   gizli saklı) + deleted_at IS NULL + kategori görünür.
-- Ayrı DB rolüne gerek yok; forTenant(id) ile filtre yeterlidir.
-- (prd.md: public erişim ayrı endpoint + rate-limit ile; uygulama katmanı filtreler)
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE qr_urun ENABLE ROW LEVEL SECURITY;
ALTER TABLE qr_urun FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON qr_urun;
CREATE POLICY tenant_isolation ON qr_urun
  USING      (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);

-- ─────────────────────────────────────────────────────────────────────────────
-- qr_masa — fail-closed RLS
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE qr_masa ENABLE ROW LEVEL SECURITY;
ALTER TABLE qr_masa FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON qr_masa;
CREATE POLICY tenant_isolation ON qr_masa
  USING      (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);

-- ─────────────────────────────────────────────────────────────────────────────
-- qr_garson_cagri — fail-closed RLS
-- Public yazma (misafir garson çağırma): yalnız INSERT;
-- SELECT/UPDATE yalnız authenticated tenant bağlamında.
-- Uygulama katmanı entitlement kontrolü yapar.
-- ─────────────────────────────────────────────────────────────────────────────
ALTER TABLE qr_garson_cagri ENABLE ROW LEVEL SECURITY;
ALTER TABLE qr_garson_cagri FORCE  ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON qr_garson_cagri;
CREATE POLICY tenant_isolation ON qr_garson_cagri
  USING      (tenant_id = current_setting('app.tenant_id', true)::uuid)
  WITH CHECK (tenant_id = current_setting('app.tenant_id', true)::uuid);

-- ─────────────────────────────────────────────────────────────────────────────
-- İNDEKSLER — yoksa ekle (idempotent)
-- ─────────────────────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_qr_kategori_tenant    ON qr_kategori (tenant_id);
CREATE INDEX IF NOT EXISTS idx_qr_kategori_sira      ON qr_kategori (tenant_id, sira);
CREATE INDEX IF NOT EXISTS idx_qr_urun_tenant        ON qr_urun (tenant_id);
CREATE INDEX IF NOT EXISTS idx_qr_urun_kategori      ON qr_urun (kategori_id);
CREATE INDEX IF NOT EXISTS idx_qr_urun_durum         ON qr_urun (tenant_id, durum);
CREATE INDEX IF NOT EXISTS idx_qr_masa_tenant        ON qr_masa (tenant_id);
CREATE INDEX IF NOT EXISTS idx_qr_garson_tenant      ON qr_garson_cagri (tenant_id);
CREATE INDEX IF NOT EXISTS idx_qr_garson_durum       ON qr_garson_cagri (tenant_id, durum);
