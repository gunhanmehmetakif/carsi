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
 * **Önbellek (`prd-kvkk.md` K11, denetim bulgusu B7):** Çözümleme 60 sn Redis'te tutulur.
 * Önbellek isabetinde DB'ye gidilmez → bypass gerçekleşmez → audit de yazılmaz; yani
 * "her bypass loglanır" kuralı bozulmaz, bypass'ın kendisi seyrekleşir. Yaşam döngüsü
 * uçları (üret/yenile/iptal/originler) önbelleği anında düşürür, böylece "iptal edilen
 * key sonraki istekte 401" garantisi korunur.
 *
 * `randevu.public_api.*` iç-özelliği kapalı firmada bulunsa bile 401 döner (KK#8 —
 * "randevu.public_api.* kapalı firmada ... public uçlar çalışmaz").
 */
import { CanActivate, ExecutionContext, Injectable, Optional } from "@nestjs/common";
import { createHash } from "node:crypto";
import type { Request } from "express";
import { anyMatch } from "@kodbox/capability";
import { PrismaService } from "../../../core/prisma/prisma.service";
import { AuditService } from "../../../common/audit.service";
import { AppError } from "../../../common/errors";
import { RandevuPublicRedisService } from "./randevu-public-redis.service";

/** Çözümleme önbelleği ömrü — kısa tutulur; iptal ayrıca anında düşürür (K11). */
const COZUM_TTL_SN = 60;

interface ApiKeyCozumu {
  tenantId: string;
  apiKeyId: string;
  izinliOriginler: string[];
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
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    /** Ops. — sağlanmazsa önbellek devre dışı kalır, davranış R4'teki gibi olur (test kurulumu). */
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
      throw new AppError("API_KEY_GECERSIZ", "API key gerekli", undefined, 401);
    }

    const apiKeyHash = createHash("sha256").update(hamKey, "utf8").digest("hex");
    const cozum = await this.cozumle(apiKeyHash, request);

    // Entitlement kapısı — ÖNBELLEKLENMEZ (bkz. redis servisindeki gerekçe): modül
    // firmada kapatılınca public uçlar anında durmalı (KK#8).
    const entitlements = await this.prisma.forTenant(cozum.tenantId).entitlement.findMany({
      select: { capabilityKey: true },
    });
    const publicApiAktif = anyMatch(
      entitlements.map((e) => e.capabilityKey),
      "randevu.public_api.kullan",
    );
    if (!publicApiAktif) {
      throw new AppError("API_KEY_GECERSIZ", "Public API bu firmada aktif değil", undefined, 401);
    }

    request.randevuPublic = cozum;
    return true;
  }

  /**
   * Key → tenant çözümlemesi. Önbellekte varsa DB'ye HİÇ gidilmez → bypass da olmaz →
   * audit de yazılmaz (yazılacak bir bypass yok). Önbellek yoksa gerçek bypass sorgusu
   * yapılır ve o sorgu audit'e yazılır (PRD Mimari #9 korunur).
   *
   * Audit'e IP yalnız POST'ta yazılır (`prd-kvkk.md` K11): salt-okuma sorgularında
   * ziyaretçi IP'sini kalıcı, append-only bir tabloya yazmak veri minimizasyonuna aykırı;
   * POST'ta ise IP zaten randevu kaydının kendi audit satırıyla ilişkilidir.
   */
  private async cozumle(apiKeyHash: string, request: Request): Promise<ApiKeyCozumu> {
    const onbellek = await this.redis?.apiKeyCozumGetir(apiKeyHash);
    if (onbellek) {
      return JSON.parse(onbellek) as ApiKeyCozumu;
    }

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
      ip: request.method === "POST" ? istekIp(request) : null,
      isRlsBypass: true,
    });

    const cozum: ApiKeyCozumu = {
      tenantId: kayit.tenantId,
      apiKeyId: kayit.id,
      izinliOriginler: kayit.izinliOriginler,
    };
    await this.redis?.apiKeyCozumKaydet(apiKeyHash, JSON.stringify(cozum), COZUM_TTL_SN);
    return cozum;
  }
}
