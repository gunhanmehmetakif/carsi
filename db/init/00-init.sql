-- Kodbox — Postgres bootstrap (docker-entrypoint-initdb.d)
-- Superuser (postgres) bağlamında, kodbox veritabanına karşı çalışır.
-- Amaç: tek RLS deseni + tek bypass mekanizması (SCHEMA.md §0.2, §1.2; BACKEND.md §3).

-- citext: e-posta / slug büyük-küçük harf duyarsız benzersizlik için (SCHEMA.md §1).
CREATE EXTENSION IF NOT EXISTS citext;

-- Uygulama rolü: RLS'e TABİ. Tablolar bunun sahibinde olacak; FORCE RLS sahibe de uygulanır.
-- BYPASSRLS YOK (TESTING.md §2: app rolü RLS'i atlamamalı).
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'kodbox_app') THEN
    CREATE ROLE kodbox_app LOGIN PASSWORD 'app' CREATEDB;
  END IF;
  -- super_admin bypass rolü: BYPASSRLS. Her kullanım audit_log.is_rls_bypass=true.
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'kodbox_admin') THEN
    CREATE ROLE kodbox_admin LOGIN PASSWORD 'admin' BYPASSRLS;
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
