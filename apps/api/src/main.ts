import "reflect-metadata";
import { config as loadEnv } from "dotenv";
loadEnv();

import { NestFactory } from "@nestjs/core";
import { Logger } from "@nestjs/common";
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
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-CSRF-Token",
      "x-kodbox-tenant-slug",
    ],
  });

  // Global hata filtresi — { error: { code, message, details } } (BACKEND.md §5.2)
  app.useGlobalFilters(new AllExceptionsFilter());

  // Global yanıt sarmalayıcı — { data, meta? } (BACKEND.md §5.2)
  app.useGlobalInterceptors(new ResponseInterceptor());

  const port = Number(process.env.API_PORT ?? 3001);
  await app.listen(port);
  new Logger("Bootstrap").log(
    `Kodbox API ${port} portunda · /health · /api/v1`,
  );
}

void bootstrap();
