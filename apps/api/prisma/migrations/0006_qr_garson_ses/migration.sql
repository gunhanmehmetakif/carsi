-- 0006_qr_garson_ses — Garson çağrı sesi: iki katmanlı (Entitlement∩Grant benzeri) ayar.
-- 1. katman: qr_menu_ayarlari'na 3 kolon (firma ana anahtarı — izin + varsayılan ses türü).
-- 2. katman: qr_garson_ses_tercihi (hesap bazlı kullanıcı tercihi, tenant+user başına tek satır).
-- Desen 0004_qr_menu_ayarlari ile birebir aynı (RLS ENABLE+FORCE + fail-closed policy,
-- FK: tenant_id → tenant(id), user_id → "user"(id) — rezerve sözcük çift tırnak).

ALTER TABLE "qr_menu_ayarlari"
  ADD COLUMN "garson_sesli_anons_izin"   BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "garson_bildirim_sesi_izin" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "garson_bildirim_sesi_turu" TEXT    NOT NULL DEFAULT 'bildirim';

CREATE TABLE "qr_garson_ses_tercihi" (
    "id"                  UUID           NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"           UUID           NOT NULL,
    "user_id"             UUID           NOT NULL,
    "sesli_anons"         BOOLEAN,
    "bildirim_sesi"       BOOLEAN,
    "bildirim_sesi_turu"  TEXT,
    "created_at"          TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"          TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "qr_garson_ses_tercihi_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "qr_garson_ses_tercihi_tenant_id_user_id_key" ON "qr_garson_ses_tercihi"("tenant_id", "user_id");
CREATE INDEX "idx_qr_garson_ses_tercihi_tenant" ON "qr_garson_ses_tercihi"("tenant_id");

ALTER TABLE "qr_garson_ses_tercihi"
  ADD CONSTRAINT "qr_garson_ses_tercihi_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "qr_garson_ses_tercihi"
  ADD CONSTRAINT "qr_garson_ses_tercihi_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "qr_garson_ses_tercihi" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "qr_garson_ses_tercihi" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "qr_garson_ses_tercihi"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

GRANT ALL ON TABLE "qr_garson_ses_tercihi" TO kodbox_admin;
