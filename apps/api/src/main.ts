import "reflect-metadata";
import { config as loadEnv } from "dotenv";
loadEnv();

import { NestFactory } from "@nestjs/core";
import { Logger } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import type { Request, Response } from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter";
import { ResponseInterceptor } from "./common/interceptors/response.interceptor";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);

  // Güvenlik başlıkları (SECURITY.md §7)
  app.use(helmet());

  // Cookie parser — refresh token httpOnly cookie için (SECURITY.md §1)
  app.use(cookieParser());

  // API prefix: /api/v1 (health muaf — BACKEND.md §5.1)
  app.setGlobalPrefix("api/v1", { exclude: ["health"] });

  // CORS — panel + dev localhost (SECURITY.md §5)
  app.enableCors({
    origin: true,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    // x-kodbox-tenant-slug: misafir yüzey (qr.kodbox.com.tr) tenant'ı bu header'la
    // gönderir; cross-origin preflight'ta izinli olmazsa menü fetch'i düşer.
    // X-Api-Key + Idempotency-Key: /public/randevu/* (R4) — CORS `*` niyeti (PRD
    // §"Public API Endpoint'leri") `origin: true` (yansıtılan origin) ile zaten
    // pratikte tüm origin'lere açık; ayrı route-özel CORS gerekmedi, yalnız bu iki
    // özel header preflight allowlist'ine eklendi (Authorization zaten vardı — Bearer).
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-CSRF-Token",
      "x-kodbox-tenant-slug",
      "X-Api-Key",
      "Idempotency-Key",
    ],
  });

  // Global hata filtresi — { error: { code, message, details } } (BACKEND.md §5.2)
  app.useGlobalFilters(new AllExceptionsFilter());

  // Global yanıt sarmalayıcı — { data, meta? } (BACKEND.md §5.2)
  app.useGlobalInterceptors(new ResponseInterceptor());

  // ── OpenAPI (yalnız PUBLIC uçlar) ───────────────────────────────────────────
  // GÜVENLİK: doküman YALNIZ `/public/*` uçlarına daraltılır — iç panel (auth'lu)
  // API yüzeyi ifşa EDİLMEZ. Entegratöre teslim edilen makine-okunur sözleşme;
  // sadece JSON olarak servis edilir (interaktif UI herkese açılmaz). Global prefix
  // dışında sabit yol (bkz. FRONTEND API Dokümanları sayfası: /api-dokumanlari).
  const swaggerConfig = new DocumentBuilder()
    .setTitle("KodBox Entegrasyon API")
    .setDescription(
      "Entegratöre açık B2B uçlar. İki yüzey: (1) `/public/*` — firma web sitesi formu " +
        "(API-key + Turnstile + Origin); (2) `/n8n/*` — sunucu-sunucu otomasyon (n8n/WhatsApp, " +
        "API-key + yetkili-telefon). İç panel API'si bu dokümanda YER ALMAZ.",
    )
    .setVersion("1.0")
    .addApiKey({ type: "apiKey", name: "X-Api-Key", in: "header" }, "ApiKey")
    .build();
  const tamDoc = SwaggerModule.createDocument(app, swaggerConfig);
  const publicDoc = {
    ...tamDoc,
    // Entegratör dokümanı: hem web-formu (`/public/*`) hem otomasyon (`/n8n/*`) yüzeyleri.
    paths: Object.fromEntries(
      Object.entries(tamDoc.paths).filter(([yol]) => yol.includes("/public/") || yol.includes("/n8n/")),
    ),
  };
  app.getHttpAdapter().get("/api/v1/api-docs/public.json", (_req: Request, res: Response) => {
    res.json(publicDoc);
  });

  const port = Number(process.env.API_PORT ?? 3001);
  await app.listen(port);
  new Logger("Bootstrap").log(
    `Kodbox API ${port} portunda · /health · /api/v1`,
  );
}

void bootstrap();
