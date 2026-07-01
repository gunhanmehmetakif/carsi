-- 20260701_duyuru_rls.sql
-- Duyuru modülü — fail-closed RLS politikası (MODULE-STANDARD §1.3, SCHEMA.md §0.2, §5.1).
--
-- Bu migration Prisma migration'larından SONRA uygulanır (0001_init duyuru tablosunu
-- oluşturur; 0002_rls çekirdek tabloları kapsar; bu migration duyuru'ya özgü RLS ekler).
--
-- NULLIF(current_setting('app.tenant_id', true), '')::uuid deseni:
--   - true  → değişken set edilmemişse NULL döner (hata değil).
--   - NULLIF → set edilmiş ama boş string ise yine NULL (pool kirliliği koruması).
--   - tenant_id = NULL hiçbir satırla eşleşmez → fail-closed.
-- (Bkz. 0002_rls migration açıklaması / prd.md Risk #1.)

-- ---------------------------------------------------------------------------
-- duyuru tablosu — standart fail-closed RLS (SCHEMA.md §5.1)
-- ---------------------------------------------------------------------------
ALTER TABLE "duyuru" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "duyuru" FORCE  ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON "duyuru"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
