/**
 * Jest setupFile — testler için ortam değişkenlerini yükle (apps/api/.env).
 * RLS testleri GERÇEK Postgres ister (TESTING.md §1). DATABASE_URL (app rolü) +
 * DATABASE_URL_ADMIN (bypass rolü) tanımlı olmalı.
 */
import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";

loadEnv({ path: resolve(__dirname, "../.env") });
loadEnv(); // fallback: cwd/.env
