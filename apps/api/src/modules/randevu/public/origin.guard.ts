/**
 * OriginGuard — public randevu uçlarının 2. auth katmanı (PRD §Public API Auth
 * zinciri #2). `randevu_api_key.izinli_originler` boşsa kontrol atlanır (tümü
 * kabul); doluysa `Origin`/`Referer` listede olmalı, değilse 403 `ORIGIN_IZINSIZ`.
 *
 * Bu bir CORS mekanizması DEĞİLDİR (CORS `*` açık) — sunucu-tarafı yumuşak kontrol,
 * Origin/Referer spoof edilebildiği için güvenlik sınırı sayılmaz (asıl bariyer
 * Turnstile + DB EXCLUDE). ApiKeyGuard'dan SONRA çalışmalı (`req.randevuPublic` gerekir).
 */
import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import type { Request } from "express";
import { AppError } from "../../../common/errors";

function originKokunu(deger: string): string | null {
  try {
    return new URL(deger).origin;
  } catch {
    return null;
  }
}

@Injectable()
export class OriginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const izinliOriginler = request.randevuPublic?.izinliOriginler ?? [];
    if (izinliOriginler.length === 0) return true;

    const originHeader = request.headers["origin"];
    const refererHeader = request.headers["referer"];
    const aday =
      (typeof originHeader === "string" ? originHeader : undefined) ??
      (typeof refererHeader === "string" ? originKokunu(refererHeader) : undefined);

    if (!aday || !izinliOriginler.includes(aday)) {
      throw new AppError("ORIGIN_IZINSIZ", "İzinli olmayan origin", undefined, 403);
    }
    return true;
  }
}
