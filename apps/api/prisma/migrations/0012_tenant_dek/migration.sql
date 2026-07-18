-- 0012_tenant_dek — Firma bazlı veri şifreleme anahtarı (DEK) — SECURITY.md §13.
--
-- Envelope encryption'ın "zarf" katmanı:
--   KEK (env: KODBOX_KEK_V<n>, DB'de ASLA yok)  --sarar-->  DEK (firma başına rastgele 32 byte)
--   DEK  --şifreler-->  PII kolonları (*_sifreli) ve HKDF ile türetilen blind index (*_hmac)
--
-- Tehdit modeli: DB'ye erişen (dump/yedek/replica/DBA) yalnız `dek_sifreli`'yi görür;
-- KEK env'de olduğu için çözemez. Platform operatörü (app + KEK) çözebilir — kabul
-- edilen sınır (bkz. SECURITY.md §13 + DPA/aydınlatma metni yükümlülüğü).
--
-- tenant_id NULL = PLATFORM kapsamı (TOTP gibi firmaya ait olmayan sırlar).
-- Kod tabanının yerleşik NULL=platform konvansiyonuyla aynı (`user`, `audit_log`, `trash_item`).

CREATE TABLE "tenant_dek" (
    "id"           UUID           NOT NULL DEFAULT gen_random_uuid(),
    -- NULL = platform kapsamı; dolu = o firmanın DEK'i.
    "tenant_id"    UUID,
    -- AES-256-GCM(KEK, DEK) — format: "v1:<iv>:<authTag>:<ciphertext>" (hex).
    "dek_sifreli"  TEXT           NOT NULL,
    -- Bu DEK'i hangi KEK sürümü sarıyor. KEK rotasyonu YALNIZ bu satırları yeniden
    -- sarar (PII verisine hiç dokunulmaz) — envelope encryption'ın asıl kazancı.
    "kek_versiyon" INTEGER        NOT NULL,
    "created_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"   TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tenant_dek_pkey" PRIMARY KEY ("id")
);

-- `deleted_at` YOK — bilinçli. Bu tablo soft-delete'e tabi değildir: DEK'in silinmesi
-- crypto-shredding'in ta kendisidir (hard delete). Soft-delete edilmiş bir DEK,
-- "sildim" denilen veriyi çözülebilir bırakırdı.

-- ---------------------------------------------------------------------------
-- Benzersizlik — DİKKAT: iki ayrı indeks gerekiyor.
-- ---------------------------------------------------------------------------
-- SQL'de NULL <> NULL olduğundan, düz bir UNIQUE(tenant_id) **sınırsız sayıda**
-- NULL satıra izin verir. Bu, platform DEK'inin yarış (race) durumunda ikinci kez
-- oluşmasına ve "bir DEK'le şifrelenip diğeriyle çözülmeye çalışılan" sessiz veri
-- kaybına yol açardı. Bu yüzden platform satırı ayrı bir partial unique index ile
-- tekilleştirilir. (PG15+ `UNIQUE NULLS NOT DISTINCT` de çözerdi; partial index her
-- sürümde çalıştığı için tercih edildi.)

-- 1) Firma başına en fazla bir DEK (NULL'lar bu indekste çakışmaz).
CREATE UNIQUE INDEX "tenant_dek_tenant_id_key"
  ON "tenant_dek"("tenant_id");

-- 2) Platform kapsamında (tenant_id IS NULL) en fazla BİR satır.
CREATE UNIQUE INDEX "tenant_dek_platform_tek_idx"
  ON "tenant_dek"(("tenant_id" IS NULL))
  WHERE "tenant_id" IS NULL;

-- ---------------------------------------------------------------------------
-- FK — ON DELETE CASCADE (kod tabanındaki RESTRICT konvansiyonundan bilinçli sapma)
-- ---------------------------------------------------------------------------
-- Gerekçe: anahtar materyali, koruduğu firmadan DAHA UZUN YAŞAMAMALIDIR. CASCADE,
-- firma hangi yoldan silinirse silinsin DEK'in de gitmesini (crypto-shred) garanti
-- eder — unutulamaz. `TrashProcessor.purgeFirma()` DEK'i ayrıca açıkça siler
-- (audit + niyet netliği için); CASCADE onun emniyet kemeridir.
ALTER TABLE "tenant_dek"
  ADD CONSTRAINT "tenant_dek_tenant_id_fkey"
  FOREIGN KEY ("tenant_id") REFERENCES "tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- RLS — standart fail-closed (SCHEMA.md §0.2)
-- ---------------------------------------------------------------------------
-- Not: Gerçek erişim yolu `prisma.admin` (BYPASSRLS) üzerinden CryptoService'tir;
-- bu politika kuşak+kemerdir. tenant_id NULL (platform) satırı için
-- `NULL = <uuid>` → NULL → hiçbir tenant bağlamında görünmez: doğru davranış.
ALTER TABLE "tenant_dek" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tenant_dek" FORCE  ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON "tenant_dek"
  USING      ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK ("tenant_id" = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
