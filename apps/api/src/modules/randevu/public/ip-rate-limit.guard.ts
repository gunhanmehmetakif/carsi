/**
 * IpRateLimitGuard — public randevu uçlarının IP rate-limit katmanı (PRD §Public
 * API Auth zinciri #4 — "aşımında 429"; Mimari #11 "Rate-limit (Redis, POST+GET)").
 * Kod tabanında net-yeni: `ThrottlerGuard` hiçbir yere bağlı değil (PRD Not #6/#14),
 * bu modülde ilk kez çalışan bir Redis sabit-pencere sayaç kuruluyor.
 *
 * Tenant + IP + route birleşik anahtar (bir firmanın API key'i başka firmanın
 * limitini tüketmesin). Sabit limit: 60 istek/dk (GET ve POST aynı guard'ı kullanır;
 * ayrı limit ihtiyacı çıkarsa `@RandevuRateLimit()` dekoratörü ile override edilebilir).
 */
import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import type { Request } from "express";
import { RandevuPublicRedisService } from "./randevu-public-redis.service";
import { AppError } from "../../../common/errors";

const PENCERE_SN = 60;
const LIMIT = 60;

function istekIp(request: Request): string {
  const forwarded = request.headers["x-forwarded-for"];
  if (forwarded) {
    const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    return raw.split(",")[0].trim();
  }
  return request.ip ?? request.socket?.remoteAddress ?? "bilinmeyen";
}

@Injectable()
export class IpRateLimitGuard implements CanActivate {
  constructor(private readonly redis: RandevuPublicRedisService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const tenantId = request.randevuPublic?.tenantId ?? "anon";
    const ip = istekIp(request);
    const anahtar = `randevu:ratelimit:${tenantId}:${ip}`;

    const sayim = await this.redis.sayacArttir(anahtar, PENCERE_SN);
    if (sayim > LIMIT) {
      throw new AppError("RATE_LIMIT", "Çok fazla istek. Lütfen bekleyiniz.", undefined, 429);
    }
    return true;
  }
}
