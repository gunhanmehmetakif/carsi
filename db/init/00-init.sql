-- Çarşı — Postgres bootstrap (docker-entrypoint-initdb.d)
-- Superuser (postgres) bağlamında, carsi veritabanına karşı çalışır.
-- Amaç: tek RLS deseni + tek bypass mekanizması (SCHEMA.md §0.2, §1.2; BACKEND.md §3).

-- citext: e-posta / slug büyük-küçük harf duyarsız benzersizlik için (SCHEMA.md §1).
CREATE EXTENSION IF NOT EXISTS citext;

-- Uygulama rolü: RLS'e TABİ. Tablolar bunun sahibinde olacak; FORCE RLS sahibe de uygulanır.
-- BYPASSRLS YOK (TESTING.md §2: app rolü RLS'i atlamamalı).
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'carsi_app') THEN
    CREATE ROLE carsi_app LOGIN PASSWORD 'app' CREATEDB;
  END IF;
  -- super_admin bypass rolü: BYPASSRLS. Her kullanım audit_log.is_rls_bypass=true.
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'carsi_admin') THEN
    CREATE ROLE carsi_admin LOGIN PASSWORD 'admin' BYPASSRLS;
  END IF;
END
$$;

-- public şemasının sahipliğini app rolüne ver: migrate'i app çalıştırır, tablolar app'e ait olur.
ALTER SCHEMA public OWNER TO carsi_app;
GRANT ALL ON DATABASE carsi TO carsi_app;
GRANT ALL ON SCHEMA public TO carsi_app;

-- Bypass rolü app'in oluşturduğu nesnelere erişebilmeli (BYPASSRLS ayrıcalığı yetki vermez).
GRANT USAGE, CREATE ON SCHEMA public TO carsi_admin;
ALTER DEFAULT PRIVILEGES FOR ROLE carsi_app IN SCHEMA public
  GRANT ALL ON TABLES TO carsi_admin;
ALTER DEFAULT PRIVILEGES FOR ROLE carsi_app IN SCHEMA public
  GRANT ALL ON SEQUENCES TO carsi_admin;
