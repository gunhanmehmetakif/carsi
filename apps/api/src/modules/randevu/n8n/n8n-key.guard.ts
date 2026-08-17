/**
 * N8nKeyGuard — n8n/otomasyon uçlarının ilk auth katmanı (prd-randevu-n8n.md §2.1).
 * `ApiKeyGuard` ile BİREBİR aynı desen; farklar:
 *   - Anahtar `nk_…` (public `rk_…` değil); `randevu_n8n_key` tablosunda aranır.
 *   - Turnstile/Origin YOK (n8n tarayıcı değil). Yerine opsiyonel IP allowlist.
 *   - Entitlement `randevu.n8n_api.kullan` (kapalıysa 401 `N8N_KEY_GECERSIZ`).
 *
 * Çözümleme 60 sn Redis'te tutulur (bypass sorgusu + audit seyrekleşir); iptal/
 * yenileme önbelleği anında düşürür → "iptal edilen key sonraki istekte 401".
 * Bootstrap (RLS-bypass) sorgusu `audit_log`'a `is_rls_bypass=true`, action
 * `randevu.n8n.bootstrap` yazılır (KK-N0.2).
 */
import { CanActivate, ExecutionContext, Injectable, Optional } from "@nestjs/common";
import { createHash } from "node:crypto";
import type { Request } from "express";
import { anyMatch } from "@kodbox/capability";
import { PrismaService } from "../../../core/prisma/prisma.service";
import { AuditService } from "../../../common/audit.service";
import { AppError } from "../../../common/errors";
import { RandevuPublicRedisService } from "../public/randevu-public-redis.service";

const COZUM_TTL_SN = 60;

interface N8nKeyCozumu {
  tenantId: string;
  keyId: string;
  izinliIpler: string[];
}

function istekIp(request: Request): string | null {
  const forwarded = request.headers["x-forwarded-for"];
  if (forwarded) {
    const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    return raw.split(",")[0].trim();
  }
  return request.ip ?? request.socket?.remoteAddress ?? null;
}

@Injectable()
export class N8nKeyGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Optional() private readonly redis?: RandevuPublicRedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();

    const authHeader = request.headers["authorization"];
    const xApiKey = request.headers["x-api-key"];
    const hamKey =
      (typeof authHeader === "string" && authHeader.startsWith("Bearer ")
        ? authHeader.slice(7)
        : undefined) ?? (typeof xApiKey === "string" ? xApiKey : undefined);

    if (!hamKey) {
      throw new AppError("N8N_KEY_GECERSIZ", "n8n API anahtarı gerekli", undefined, 401);
    }

    const apiKeyHash = createHash("sha256").update(hamKey, "utf8").digest("hex");
    const cozum = await this.cozumle(apiKeyHash, request);

    // Entitlement kapısı — ÖNBELLEKLENMEZ (modül kapatılınca uçlar anında dursun).
    const entitlements = await this.prisma.forTenant(cozum.tenantId).entitlement.findMany({
      select: { capabilityKey: true },
    });
    const n8nAktif = anyMatch(entitlements.map((e) => e.capabilityKey), "randevu.n8n_api.kullan");
    if (!n8nAktif) {
      throw new AppError("N8N_KEY_GECERSIZ", "n8n API bu firmada aktif değil", undefined, 401);
    }

    // Opsiyonel IP allowlist (§2.1) — boşsa herkes; doluysa liste dışı IP 403.
    if (cozum.izinliIpler.length > 0) {
      const ip = istekIp(request);
      if (!ip || !cozum.izinliIpler.includes(ip)) {
        throw new AppError("IP_IZINSIZ", "İstemci IP'si izinli listede değil", undefined, 403);
      }
    }

    request.n8n = { tenantId: cozum.tenantId, keyId: cozum.keyId };
    return true;
  }

  private async cozumle(apiKeyHash: string, request: Request): Promise<N8nKeyCozumu> {
    const onbellek = await this.redis?.n8nKeyCozumGetir(apiKeyHash);
    if (onbellek) {
      return JSON.parse(onbellek) as N8nKeyCozumu;
    }

    const kayit = await this.prisma.admin.randevuN8nKey.findFirst({
      where: { apiKeyHash, aktif: true },
    });
    if (!kayit) {
      throw new AppError("N8N_KEY_GECERSIZ", "Geçersiz veya iptal edilmiş n8n key", undefined, 401);
    }

    await this.audit.log({
      action: "randevu.n8n.bootstrap",
      resourceType: "randevu_n8n_key",
      resourceId: kayit.id,
      actorUserId: null,
      tenantId: kayit.tenantId,
      ip: istekIp(request),
      isRlsBypass: true,
    });

    const cozum: N8nKeyCozumu = {
      tenantId: kayit.tenantId,
      keyId: kayit.id,
      izinliIpler: kayit.izinliIpler,
    };
    await this.redis?.n8nKeyCozumKaydet(apiKeyHash, JSON.stringify(cozum), COZUM_TTL_SN);
    return cozum;
  }
}
