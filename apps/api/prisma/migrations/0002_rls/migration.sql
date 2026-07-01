-- 0002_rls — Fail-closed RLS politikaları (SCHEMA.md §0.2, §3.1, §7).
-- Prisma migration'ları RLS getirmez → bu raw SQL migration zorunludur.
-- Her tenant-bağlı tabloda: ENABLE + FORCE RLS, USING **ve** WITH CHECK =
--   NULLIF(current_setting('app.tenant_id', true), '')::uuid
-- `current_setting(..., true)`: değişken yoksa hata değil NULL döner.
-- NULLIF(...,'') NEDEN? Custom bir GUC bir bağlantıda BİR KEZ set_config edilince,
-- SET LOCAL transaction sonunda onu "tanımsız"a değil BOŞ STRING'e ('') döndürür.
-- ''::uuid → "invalid input syntax for type uuid" hatası (fail-OPEN değil ama crash).
-- NULLIF ile '' → NULL → hiçbir satırla eşleşmez → gerçek fail-closed, havuzdan
-- (pool) gelen kirli bağlantıda da. (prd.md Risk #1'in tam olarak öngördüğü incelik;
-- Faz 0 PoC Test B bunu yakaladı.) Okuma + INSERT (WITH CHECK) ikisinde de.
-- super_admin (kodbox_admin) BYPASSRLS ile atlar; her kullanım
-- audit_log.is_rls_bypass=true ile loglanır.
-- Rezerve sözcükler (`user`, `grant`) çift tırnaklı (SCHEMA.md §0.0).

-- ---------------------------------------------------------------------------
-- 0) Partial unique: e-posta soft-delete'te tekrar atanabilir (SCHEMA.md §0.1.1/§1.2)
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX "user_eposta_aktif_key" ON "user" ("eposta")
  WHERE "deleted_at" IS NULL;

-- ---------------------------------------------------------------------------
-- 1) tenant — politika `id` üzerinde (tenant kullanıcısı yalnız kendi firmasını)
-- ---------------------------------------------------------------------------
ALTER TABLE "tenant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "tenant"
  USING      ("id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 2) Standart fail-closed (tenant_id) — user, tenant_module, entitlement, grant,
--    trash_item, email_log
-- ---------------------------------------------------------------------------
ALTER TABLE "user" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "user"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "tenant_module" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant_module" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "tenant_module"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "entitlement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "entitlement" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "entitlement"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "grant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "grant" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "grant"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "trash_item" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "trash_item" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "trash_item"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE "email_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "email_log" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "email_log"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 3) audit_log — append-only: yalnız SELECT + INSERT politikası (SCHEMA.md §3.1).
--    UPDATE/DELETE politikası YOK → app rolüne kapalı. Platform geneli okuma +
--    tenant_id IS NULL yazma yalnız bypass (kodbox_admin).
-- ---------------------------------------------------------------------------
ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_log" FORCE  ROW LEVEL SECURITY;
CREATE POLICY audit_tenant_select ON "audit_log" FOR SELECT
  USING ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
CREATE POLICY audit_tenant_insert ON "audit_log" FOR INSERT
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 4) Bypass rolüne açık yetki (kemer+kuşak; init'teki default privileges'a ek).
--    BYPASSRLS yalnız RLS'i atlar; tablo ayrıcalıklarını ayrıca vermek gerekir.
-- ---------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO kodbox_admin;
GRANT ALL ON ALL TABLES IN SCHEMA public TO kodbox_admin;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO kodbox_admin;
