-- Kodbox — PROD Postgres bootstrap (Coolify/yönetilen Postgres için TEK SEFERLİK).
-- Yerelde bu işi docker-compose (db/init/00-init.sql) otomatik yapar; prod'da
-- yönetilen Postgres sana yalnız `postgres` süperkullanıcısını verdiği için
-- kodbox_app (RLS'e tabi) + kodbox_admin (BYPASSRLS) rollerini ELLE kurman gerekir.
--
-- ÇALIŞTIRMA (Coolify Postgres terminalinde ya da psql ile), superuser olarak:
--   1) createdb kodbox            (veritabanı yoksa)
--   2) psql -U postgres -d kodbox -f 01-roles.sql
--   ⚠️ MUTLAKA `kodbox` VERİTABANINA BAĞLIYKEN çalıştır (aşağıdaki \c satırı bunu sağlar).
--
-- ⚠️ ŞİFRELERİ DEĞİŞTİR: aşağıdaki 'DEGISTIR_*' değerlerini güçlü şifrelerle değiştir
-- ve AYNI şifreleri Coolify env'inde DATABASE_URL / DATABASE_URL_ADMIN içine yaz.

\c kodbox

-- citext: e-posta / slug büyük-küçük harf duyarsız benzersizlik (SCHEMA.md §1).
CREATE EXTENSION IF NOT EXISTS citext;

DO $$
BEGIN
  -- Uygulama rolü: RLS'e TABİ (BYPASSRLS YOK). Tablolar bunun sahibinde; FORCE RLS sahibe de uygulanır.
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'kodbox_app') THEN
    CREATE ROLE kodbox_app LOGIN PASSWORD 'DEGISTIR_app_sifresi' CREATEDB;
  END IF;
  -- super_admin bypass rolü: BYPASSRLS. Her kullanım audit_log.is_rls_bypass=true.
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'kodbox_admin') THEN
    CREATE ROLE kodbox_admin LOGIN PASSWORD 'DEGISTIR_admin_sifresi' BYPASSRLS;
  END IF;
END
$$;

-- public şemasının sahipliğini app rolüne ver: migrate'i app çalıştırır, tablolar app'e ait olur.
ALTER SCHEMA public OWNER TO kodbox_app;
GRANT ALL ON DATABASE kodbox TO kodbox_app;
GRANT ALL ON SCHEMA public TO kodbox_app;

-- Bypass rolü app'in oluşturduğu nesnelere erişebilmeli (BYPASSRLS ayrıcalığı yetki vermez).
GRANT USAGE, CREATE ON SCHEMA public TO kodbox_admin;
ALTER DEFAULT PRIVILEGES FOR ROLE kodbox_app IN SCHEMA public
  GRANT ALL ON TABLES TO kodbox_admin;
ALTER DEFAULT PRIVILEGES FOR ROLE kodbox_app IN SCHEMA public
  GRANT ALL ON SEQUENCES TO kodbox_admin;

-- Bağlantı dizeleri (Coolify env'ine bunları yaz — host/port yönetilen Postgres'e göre):
--   DATABASE_URL       = postgresql://kodbox_app:DEGISTIR_app_sifresi@<db-host>:5432/kodbox?schema=public
--   DATABASE_URL_ADMIN = postgresql://kodbox_admin:DEGISTIR_admin_sifresi@<db-host>:5432/kodbox?schema=public
