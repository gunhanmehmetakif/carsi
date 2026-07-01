import { Injectable, NestMiddleware, Logger } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { Request, Response, NextFunction } from "express";
import { runWithTenant } from "../core/prisma/tenant-context";
import type { CurrentUser } from "./decorators/current-user.decorator";

/** JWT access payload (BUILD CONTRACT §2). */
interface JwtPayload {
  sub: string;
  tenantId: string | null;
  role: CurrentUser["role"];
}

/**
 * AuthContextMiddleware — global NestMiddleware; tüm route'lara uygulanır.
 *
 * Görevleri (BUILD CONTRACT §3):
 *   1. `Authorization: Bearer <token>` header'ını okur.
 *   2. JWT'yi @nestjs/jwt JwtService ile doğrular (access secret).
 *   3. Geçerliyse `req.user = { userId, tenantId, role }` set eder.
 *   4. tenantId varsa downstream'i `runWithTenant(tenantId, () => next())` içinde çalıştırır
 *      (AsyncLocalStorage ile RLS bağlamı taşınır → Prisma SET LOCAL çalışır).
 *   5. Geçersiz/eksik token → sessizce `next()` (guard reddeder).
 *
 * AppModule.configure() ile tüm route'lara bağlanır.
 */
@Injectable()
export class AuthContextMiddleware implements NestMiddleware {
  private readonly logger = new Logger(AuthContextMiddleware.name);

  constructor(private readonly jwtService: JwtService) {}

  use(req: Request, _res: Response, next: NextFunction): void {
    const rawAuth = req.headers["authorization"];
    // Authorization header her zaman tek değerli string'dir; dizi ise atla
    const authHeader = typeof rawAuth === "string" ? rawAuth : undefined;

    if (!authHeader?.startsWith("Bearer ")) {
      next();
      return;
    }

    const token = authHeader.slice(7);

    try {
      const payload = this.jwtService.verify<JwtPayload>(token);

      req.user = {
        userId: payload.sub,
        tenantId: payload.tenantId ?? null,
        role: payload.role,
      };

      if (payload.tenantId) {
        // Tüm downstream pipeline'ı (guard, interceptor, handler) tenant bağlamında çalıştır
        runWithTenant(payload.tenantId, () => next());
      } else {
        // platform_admin veya tenant bağlamı olmayan istek
        next();
      }
    } catch (err) {
      // Geçersiz/süresi dolmuş token → sessizce geç; JwtAuthGuard reddeder
      this.logger.debug(
        `Token doğrulama başarısız (guard reddedecek): ${(err as Error).message}`,
      );
      next();
    }
  }
}
