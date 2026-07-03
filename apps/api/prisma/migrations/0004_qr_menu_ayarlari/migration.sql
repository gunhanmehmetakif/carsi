-- 0004_qr_menu_ayarlari — QR Menü genel ayarları (tenant başına tek satır).
-- İlk kullanım: misafir açılış animasyonu aç/kapat + tür seçimi.
-- Desen 0003_modules ile birebir aynı (RLS ENABLE+FORCE + fail-closed policy,
-- FK: tenant_id → tenant(id), updated_by → "user"(id) ON DELETE RESTRICT).
-- created_by yok — bu tablo tek satırlık bir ayar kaydı, upsert ile yönetilir.

CREATE TABLE "qr_menu_ayarlari" (
    "id"                        UUID             NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"                 UUID             NOT NULL,
    "acilis_animasyonu_aktif"   BOOLEAN          NOT NULL DEFAULT false,
    "acilis_animasyonu_turu"    TEXT             NOT NULL DEFAULT 'coffee-love',
    "created_at"                TIMESTAMPTZ(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"                TIMESTAMPTZ(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by"                UUID,

    CONSTRAINT "qr_menu_ayarlari_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "qr_menu_ayarlari_tenant_id_key" ON "qr_menu_ayarlari"("tenant_id");

ALTER TABLE "qr_menu_ayarlari"
  ADD CONSTRAINT "qr_menu_ayarlari_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "qr_menu_ayarlari"
  ADD CONSTRAINT "qr_menu_ayarlari_updated_by_fkey"
  FOREIGN KEY ("updated_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "qr_menu_ayarlari" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "qr_menu_ayarlari" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "qr_menu_ayarlari"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

GRANT ALL ON TABLE "qr_menu_ayarlari" TO kodbox_admin;
