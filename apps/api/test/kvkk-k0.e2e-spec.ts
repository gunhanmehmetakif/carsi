/**
 * KVKK K0 — "Hijyen" fazı testleri (`dosyalar/prd-kvkk.md` §8 KK-K0).
 *
 * Kapsam (denetim bulguları B5 · B7 · B13):
 *   1. `TenantOnlyGuard` — platform_admin firma verisine bu yoldan erişemez: 403
 *      TENANT_BAGLAMI_YOK (eskiden servis katmanında fail-closed 500 idi).
 *   2. `ApiKeyGuard` çözümleme önbelleği (K11) — ikinci istek DB'ye gitmez, dolayısıyla
 *      **yeni bootstrap audit satırı yazılmaz**; "her bypass loglanır" kuralı korunur.
 *   3. Önbellek geçersizleştirme — `apiKeyIptal` sonrası ANINDA 401 (KK#6 garantisi
 *      TTL'e bırakılmaz).
 *   4. Bootstrap audit'te IP yalnız POST'ta (K11) — salt-okuma sorgusunda ziyaretçi
 *      IP'si append-only tabloya yazılmaz.
 *   5. `TurnstileService.dogrula` artık IP almaz (K12) — imza seviyesinde garanti.
 *
 * Desen: randevu-r4-public.e2e-spec.ts ile birebir (gerçek Postgres + gerçek Redis,
 * Nest DI'sız doğrudan örnekleme).
 */
import type { ExecutionContext } from "@nestjs/common";
import type { Request } from "express";
import { PrismaClient } from "@prisma/client";
import { PrismaService } from "../src/core/prisma/prisma.service";
import { CryptoService } from "../src/core/crypto/crypto.service";
import { RlsBypassService } from "../src/core/tenant/rls-bypass.service";
import { EnvKekProvider } from "../src/core/crypto/kek-provider";
import { AuditService } from "../src/common/audit.service";
import { RealtimeService } from "../src/core/realtime/realtime.service";
import { TenantOnlyGuard } from "../src/common/guards/tenant-only.guard";
import { RandevuService } from "../src/modules/randevu/randevu.service";
import { ApiKeyGuard } from "../src/modules/randevu/public/api-key.guard";
import { TurnstileService } from "../src/modules/randevu/public/turnstile.service";
import { RandevuPublicRedisService } from "../src/modules/randevu/public/randevu-public-redis.service";
import type { CurrentUser } from "../src/common/decorators/current-user.decorator";

const SLUG = "__kvkk_k0__";

let admin: PrismaClient;
let prismaService: PrismaService;
let redis: RandevuPublicRedisService;
let svc: RandevuService;
let audit: AuditService;
let tenantId: string;
let user: CurrentUser;

function fakeCtx(req: Partial<Request>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({}) }),
  } as unknown as ExecutionContext;
}

async function temizle(): Promise<void> {
  const t = await admin.tenant.findFirst({ where: { slug: SLUG }, select: { id: true } });
  if (!t) return;
  await admin.randevuApiKey.deleteMany({ where: { tenantId: t.id } });
  await admin.entitlement.deleteMany({ where: { tenantId: t.id } });
  await admin.auditLog.deleteMany({ where: { tenantId: t.id } });
  await admin.user.deleteMany({ where: { tenantId: t.id } });
  await admin.tenant.delete({ where: { id: t.id } });
}

/** O firmanın bootstrap audit satır sayısı — önbellek isabetinde ARTMAMALI. */
async function bootstrapSayisi(): Promise<number> {
  return admin.auditLog.count({ where: { tenantId, action: "randevu.public_api.bootstrap" } });
}

beforeAll(async () => {
  admin = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_ADMIN } } });
  await admin.$connect();
  await temizle();

  const tenant = await admin.tenant.create({ data: { ad: "KVKK K0 Firma", slug: SLUG, kullaniciLimiti: 5 } });
  tenantId = tenant.id;
  const adminUser = await admin.user.create({
    data: { tenantId, eposta: "admin@kvkk-k0.local", ad: "K0 Admin", rol: "tenant_admin" },
  });
  user = { userId: adminUser.id, tenantId, role: "tenant_admin" };
  await admin.entitlement.create({ data: { tenantId, capabilityKey: "randevu.public_api.*" } });

  prismaService = new PrismaService();
  await prismaService.onModuleInit();
  redis = new RandevuPublicRedisService();
  redis.onModuleInit();

  const rlsBypass = new RlsBypassService(prismaService);
  const crypto = new CryptoService(prismaService, rlsBypass, new EnvKekProvider());
  audit = new AuditService(prismaService);
  const fakeRealtime = {
    emitToTenant() {},
    emitToUser() {},
    emitToPlatform() {},
    revokeSession() {},
  } as unknown as RealtimeService;

  // 5. bağımlılık (@Optional publicRedis) — önbellek geçersizleştirme bu servisten geçer.
  svc = new RandevuService(prismaService, crypto, audit, fakeRealtime, redis);
});

afterAll(async () => {
  await temizle();
  await redis.onModuleDestroy();
  await admin.$disconnect();
  await prismaService.onModuleDestroy();
});

// ---------------------------------------------------------------------------
// 1. TenantOnlyGuard (bulgu B13)
// ---------------------------------------------------------------------------

describe("KVKK K0 — TenantOnlyGuard", () => {
  const guard = new TenantOnlyGuard();

  it("firma kullanıcısı geçer", () => {
    const req = { user } as unknown as Request;
    expect(guard.canActivate(fakeCtx(req))).toBe(true);
  });

  it("platform_admin (tenantId yok) → 403 TENANT_BAGLAMI_YOK", () => {
    const platformUser: CurrentUser = { userId: "pa", tenantId: null, role: "platform_admin" };
    const req = { user: platformUser } as unknown as Request;
    expect(() => guard.canActivate(fakeCtx(req))).toThrow(
      expect.objectContaining({ code: "TENANT_BAGLAMI_YOK", httpStatus: 403 }),
    );
  });

  it("kullanıcı yok → 401", () => {
    const req = {} as unknown as Request;
    expect(() => guard.canActivate(fakeCtx(req))).toThrow(
      expect.objectContaining({ code: "UNAUTHENTICATED" }),
    );
  });
});

// ---------------------------------------------------------------------------
// 2-4. ApiKeyGuard önbelleği (K11 · bulgu B7)
// ---------------------------------------------------------------------------

describe("KVKK K0 — ApiKeyGuard çözümleme önbelleği", () => {
  let hamKey: string;
  let guard: ApiKeyGuard;

  beforeAll(async () => {
    const uretim = await svc.apiKeyUret(tenantId, user, null);
    hamKey = uretim.apiKey;
    guard = new ApiKeyGuard(prismaService, audit, redis);
  });

  it("ilk istek bypass sorgusu yapar ve audit yazar; ikinci istek önbellekten gelir, YENİ audit yazmaz", async () => {
    const oncesi = await bootstrapSayisi();

    const req1 = {
      method: "GET",
      headers: { authorization: `Bearer ${hamKey}` },
      ip: "203.0.113.5",
    } as unknown as Request;
    await expect(guard.canActivate(fakeCtx(req1))).resolves.toBe(true);
    expect(req1.randevuPublic?.tenantId).toBe(tenantId);

    const ilkSonrasi = await bootstrapSayisi();
    expect(ilkSonrasi).toBe(oncesi + 1);

    // Aynı key ile 3 istek daha — hepsi önbellekten, tek bir audit satırı bile eklenmemeli.
    for (let i = 0; i < 3; i++) {
      const req = {
        method: "GET",
        headers: { authorization: `Bearer ${hamKey}` },
        ip: "203.0.113.5",
      } as unknown as Request;
      await expect(guard.canActivate(fakeCtx(req))).resolves.toBe(true);
      expect(req.randevuPublic?.tenantId).toBe(tenantId);
    }

    expect(await bootstrapSayisi()).toBe(ilkSonrasi);
  });

  it("GET bootstrap audit'inde IP YAZILMAZ (veri minimizasyonu)", async () => {
    const getLog = await admin.auditLog.findFirst({
      where: { tenantId, action: "randevu.public_api.bootstrap" },
      orderBy: { createdAt: "desc" },
    });
    expect(getLog).not.toBeNull();
    expect(getLog?.ip).toBeNull();
    expect(getLog?.isRlsBypass).toBe(true);
  });

  it("POST bootstrap audit'inde IP yazılır (randevu kaydıyla ilişkili)", async () => {
    // Önbelleği düşür ki gerçek bypass sorgusu (ve audit) yeniden yapılsın.
    await svc.apiKeyOriginlerGuncelle(tenantId, [], user, null);

    const req = {
      method: "POST",
      headers: { authorization: `Bearer ${hamKey}` },
      ip: "203.0.113.77",
    } as unknown as Request;
    await expect(guard.canActivate(fakeCtx(req))).resolves.toBe(true);

    const postLog = await admin.auditLog.findFirst({
      where: { tenantId, action: "randevu.public_api.bootstrap" },
      orderBy: { createdAt: "desc" },
    });
    expect(postLog?.ip).toBe("203.0.113.77");
  });

  it("origin listesi değişince önbellek düşer → yeni liste anında görünür", async () => {
    await svc.apiKeyOriginlerGuncelle(tenantId, ["https://yeni-site.com"], user, null);

    const req = {
      method: "GET",
      headers: { authorization: `Bearer ${hamKey}` },
      ip: "203.0.113.5",
    } as unknown as Request;
    await guard.canActivate(fakeCtx(req));
    expect(req.randevuPublic?.izinliOriginler).toEqual(["https://yeni-site.com"]);
  });

  it("iptal edilen key önbellekte olsa bile ANINDA 401 (KK#6)", async () => {
    // Önce önbelleği ısıt — iptalin TTL beklemeden etki ettiğini kanıtlamak için şart.
    const isitma = {
      method: "GET",
      headers: { authorization: `Bearer ${hamKey}` },
      ip: "203.0.113.5",
    } as unknown as Request;
    await expect(guard.canActivate(fakeCtx(isitma))).resolves.toBe(true);

    await svc.apiKeyIptal(tenantId, user, null);

    const req = {
      method: "GET",
      headers: { authorization: `Bearer ${hamKey}` },
      ip: "203.0.113.5",
    } as unknown as Request;
    await expect(guard.canActivate(fakeCtx(req))).rejects.toMatchObject({
      code: "API_KEY_GECERSIZ",
      httpStatus: 401,
    });
  });
});

// ---------------------------------------------------------------------------
// 5. Turnstile (K12 · bulgu B5)
// ---------------------------------------------------------------------------

describe("KVKK K0 — Turnstile'a IP aktarımı yok", () => {
  it("dogrula() tek parametre alır; ziyaretçi IP'si dışarı çıkmaz", async () => {
    const turnstile = new TurnstileService();
    // İmza garantisi: fonksiyon tek parametreli (ikinci argüman kalsaydı length=2 olurdu).
    expect(turnstile.dogrula.length).toBe(1);

    const eskiDeger = process.env.TURNSTILE_SECRET_KEY;
    delete process.env.TURNSTILE_SECRET_KEY;
    try {
      await expect(turnstile.dogrula(undefined)).resolves.toBe(true);
    } finally {
      if (eskiDeger) process.env.TURNSTILE_SECRET_KEY = eskiDeger;
    }
  });
});
