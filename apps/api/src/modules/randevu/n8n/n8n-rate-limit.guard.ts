/**
 * N8nRateLimitGuard — n8n uçlarının rate-limit katmanı (prd-randevu-n8n.md §2.2).
 * Public tarafın Redis sabit-pencere sayacını yeniden kullanır; anahtar-başına
 * (keyId) kova — bir firmanın n8n trafiği başka firmanınkini tüketmez. Aşımda 429.
 * n8n güvenilir sunucu olduğundan public'ten daha yüksek limit.
 */
import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import type { Request } from "express";
import { RandevuPublicRedisService } from "../public/randevu-public-redis.service";
import { AppError } from "../../../common/errors";

const PENCERE_SN = 60;
const LIMIT = 300; // anahtar-başına dakikalık (güvenilir sunucu; public 60/dk)

@Injectable()
export class N8nRateLimitGuard implements CanActivate {
  constructor(private readonly redis: RandevuPublicRedisService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    // N8nKeyGuard'dan sonra çalışır → req.n8n dolu. Anahtar-başına kova.
    const anahtar = `randevu:n8n:ratelimit:${request.n8n?.keyId ?? "anon"}`;

    const sayim = await this.redis.sayacArttir(anahtar, PENCERE_SN);
    if (sayim > LIMIT) {
      throw new AppError("RATE_LIMIT", "Çok fazla istek. Lütfen bekleyiniz.", undefined, 429);
    }
    return true;
  }
}
