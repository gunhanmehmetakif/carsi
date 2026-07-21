/**
 * ApiKeyGuard — public randevu uçlarının ilk auth katmanı (PRD §Public API Auth
 * zinciri #1, Mimari #8/#9). `Authorization: Bearer <api_key>` veya `X-API-Key`
 * header'ından ham key okunur, SHA-256 hash'i `randevu_api_key` tablosunda
 * (RLS'siz — yalnız super_admin `prisma.admin` ile yönetir) aranır.
 *
 * Bulunursa: tenantId `req.randevuPublic`'e yazılır (sonraki guard/controller/servis
 * bunu kullanır — ALS/JWT yok, public istekte tenant bağlamı yalnız bu alanla taşınır).
 * Bootstrap sorgusu (RLS-bypass) audit'e yazılır (Mimari #9 — "API key bootstrap bypass
 * sorgusu loglanır", KK#9).
 *
 * `randevu.public_api.*` iç-özelliği kapalı firmada bulunsa bile 401 döner (KK#8 —
 * "randevu.public_api.* kapalı firmada ... public uçlar çalışmaz").
 */
import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import type { Request } from "express";
import { anyMatch } from "@kodbox/capability";
import { PrismaService } from "../../../core/prisma/prisma.service";
import { AuditService } from "../../../common/audit.service";
import { AppError } from "../../../common/errors";

function istekIp(request: Request): string | null {
  const forwarded = request.headers["x-forwarded-for"];
  if (forwarded) {
    const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    return raw.split(",")[0].trim();
  }
  return request.ip ?? request.socket?.remoteAddress ?? null;
}

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const ip = istekIp(request);

    const authHeader = request.headers["authorization"];
    const xApiKey = request.headers["x-api-key"];
    const hamKey =
      (typeof authHeader === "string" && authHeader.startsWith("Bearer ")
        ? authHeader.slice(7)
        : undefined) ?? (typeof xApiKey === "string" ? xApiKey : undefined);

    if (!hamKey) {
      throw new AppError("API_KEY_GECERSIZ", "API key gerekli", undefined, 401);
    }

    const apiKeyHash = createHash("sha256").update(hamKey, "utf8").digest("hex");

    // RLS-bypass bootstrap sorgusu — yalnız burada, tenant çözülene kadar.
    const kayit = await this.prisma.admin.randevuApiKey.findFirst({
      where: { apiKeyHash, aktif: true },
    });
    if (!kayit) {
      throw new AppError("API_KEY_GECERSIZ", "Geçersiz veya iptal edilmiş API key", undefined, 401);
    }

    await this.audit.log({
      action: "randevu.public_api.bootstrap",
      resourceType: "randevu_api_key",
      resourceId: kayit.id,
      actorUserId: null,
      tenantId: kayit.tenantId,
      ip,
      isRlsBypass: true,
    });

    const entitlements = await this.prisma.forTenant(kayit.tenantId).entitlement.findMany({
      select: { capabilityKey: true },
    });
    const publicApiAktif = anyMatch(
      entitlements.map((e) => e.capabilityKey),
      "randevu.public_api.kullan",
    );
    if (!publicApiAktif) {
      throw new AppError("API_KEY_GECERSIZ", "Public API bu firmada aktif değil", undefined, 401);
    }

    request.randevuPublic = { tenantId: kayit.tenantId, apiKeyId: kayit.id, izinliOriginler: kayit.izinliOriginler };
    return true;
  }
}
