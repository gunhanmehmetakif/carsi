-- 0005_notifications — Bildirim Çekirdek Servisi: notification, notification_receipt,
-- push_subscription (SCHEMA.md §3.7-3.9, BACKEND.md §5.5-5.6).
-- Yeni enum: notification_onem (SCHEMA.md §0.3).
-- Desen 0003_modules/0004_qr_menu_ayarlari ile birebir aynı: ENABLE+FORCE RLS +
-- fail-closed politika (NULLIF deseni, 0002_rls ile birebir).
-- Rezerve sözcük "user" çift tırnaklı (SCHEMA.md §0.0).
-- FK: tenant_id → tenant(id); notification_id → notification(id); user_id/created_by
--     → "user"(id) (ON DELETE RESTRICT — kullanıcılar soft-delete ile silinir, FK
--     hiçbir zaman ihlal edilmez; SET NULL değil, SCHEMA.md §0.1).
-- notification.created_by NULLable — misafir-tetiklemeli olaylarda NULL (SCHEMA §3.7).
-- notification_receipt: UNIQUE(notification_id, user_id) + kısmi indeks (user_id)
--     WHERE read_at IS NULL (okunmamış sayaç performansı).
-- push_subscription.endpoint: kısmi unique WHERE deleted_at IS NULL (SCHEMA §3.9,
--     §0.1.1 konvansiyonu — user.eposta ile aynı desen, 0002_rls'teki
--     user_eposta_aktif_key ile birebir).
-- GRANT ALL → kodbox_admin (bypass rolü için).

-- ---------------------------------------------------------------------------
-- 1) Enum
-- ---------------------------------------------------------------------------

CREATE TYPE "notification_onem" AS ENUM ('info', 'uyari', 'kritik');

-- ---------------------------------------------------------------------------
-- 2) notification (SCHEMA.md §3.7)
-- ---------------------------------------------------------------------------

CREATE TABLE "notification" (
    "id"           UUID                 NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"    UUID                 NOT NULL,
    "tur"          TEXT                 NOT NULL,
    "baslik"       TEXT                 NOT NULL,
    "govde"        TEXT,
    "veri"         JSONB,
    "onem"         "notification_onem"  NOT NULL DEFAULT 'info',
    "kaynak_modul" TEXT                 NOT NULL,
    "created_at"   TIMESTAMPTZ(6)       NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by"   UUID,
    "deleted_at"   TIMESTAMPTZ(6),

    CONSTRAINT "notification_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "notification_tenant_id_idx"            ON "notification"("tenant_id");
CREATE INDEX "notification_tenant_id_created_at_idx" ON "notification"("tenant_id", "created_at");
CREATE INDEX "notification_tur_idx"                  ON "notification"("tur");

ALTER TABLE "notification"
  ADD CONSTRAINT "notification_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "notification"
  ADD CONSTRAINT "notification_created_by_fkey"
  FOREIGN KEY ("created_by") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "notification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "notification"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 3) notification_receipt (SCHEMA.md §3.8)
-- ---------------------------------------------------------------------------

CREATE TABLE "notification_receipt" (
    "id"              UUID           NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"       UUID           NOT NULL,
    "notification_id" UUID           NOT NULL,
    "user_id"         UUID           NOT NULL,
    "read_at"         TIMESTAMPTZ(6),
    "created_at"      TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_receipt_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "notification_receipt_notification_id_user_id_key"
  ON "notification_receipt"("notification_id", "user_id");
CREATE INDEX "notification_receipt_tenant_id_idx"       ON "notification_receipt"("tenant_id");
CREATE INDEX "notification_receipt_notification_id_idx" ON "notification_receipt"("notification_id");
-- Kısmi indeks — okunmamış sayaç performansı (SCHEMA.md §3.8).
CREATE INDEX "notification_receipt_user_id_unread_idx"
  ON "notification_receipt"("user_id") WHERE "read_at" IS NULL;

ALTER TABLE "notification_receipt"
  ADD CONSTRAINT "notification_receipt_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "notification_receipt"
  ADD CONSTRAINT "notification_receipt_notification_id_fkey"
  FOREIGN KEY ("notification_id") REFERENCES "notification"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "notification_receipt"
  ADD CONSTRAINT "notification_receipt_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "notification_receipt" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification_receipt" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "notification_receipt"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 4) push_subscription (SCHEMA.md §3.9)
-- ---------------------------------------------------------------------------

CREATE TABLE "push_subscription" (
    "id"            UUID           NOT NULL DEFAULT gen_random_uuid(),
    "tenant_id"     UUID           NOT NULL,
    "user_id"       UUID           NOT NULL,
    "endpoint"      TEXT           NOT NULL,
    "p256dh"        TEXT           NOT NULL,
    "auth"          TEXT           NOT NULL,
    "user_agent"    TEXT,
    "created_at"    TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at"  TIMESTAMPTZ(6),
    "deleted_at"    TIMESTAMPTZ(6),

    CONSTRAINT "push_subscription_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "push_subscription_tenant_id_idx" ON "push_subscription"("tenant_id");
CREATE INDEX "push_subscription_user_id_idx"   ON "push_subscription"("user_id");
-- Kısmi unique — soft-delete/expired abonelik endpoint'i yeniden abone olununca
-- serbest olmalı (SCHEMA.md §3.9, §0.1.1 — user_eposta_aktif_key ile birebir desen).
CREATE UNIQUE INDEX "push_subscription_endpoint_aktif_key"
  ON "push_subscription"("endpoint") WHERE "deleted_at" IS NULL;

ALTER TABLE "push_subscription"
  ADD CONSTRAINT "push_subscription_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "push_subscription"
  ADD CONSTRAINT "push_subscription_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "push_subscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "push_subscription" FORCE  ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "push_subscription"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

-- ---------------------------------------------------------------------------
-- 5) GRANT — bypass rolüne yeni tablolar açılır (0002_rls deseniyle uyumlu).
--    0002_rls'deki "GRANT ALL ON ALL TABLES" yalnız o anki tabloları kapsar;
--    sonraki tablolar için açıkça tekrar grant gerekir.
-- ---------------------------------------------------------------------------

GRANT ALL ON TABLE "notification"         TO kodbox_admin;
GRANT ALL ON TABLE "notification_receipt" TO kodbox_admin;
GRANT ALL ON TABLE "push_subscription"    TO kodbox_admin;
