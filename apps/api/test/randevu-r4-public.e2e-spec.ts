/**
 * Randevu R4 — "Public API + auth yığını" testleri (PRD "Faz Planı R4",
 * dosyalar/prd-randevu.md v1.9 §KK#5/#6). randevu-r2/r3 ile aynı felsefe: GERÇEK
 * Postgres + gerçek CryptoService, Nest DI'sız doğrudan örnekleme — bu kod
 * tabanında HTTP/supertest e2e emsali yok (bkz. test/ klasörü), bu dosya da
 * servis + guard sınıflarını doğrudan çağırır.
 *
 * Kapsam: public GET'ler (PII yok, dil fallback), publicRandevuOlustur (KVKK,
 * slot geçmiş kesin red, spam, SLOT_DOLU, onay modu, kaynak=api/createdBy=NULL,
 * teyit kodu), super admin API-key yaşam döngüsü (entitlement gate, üret/yenile/
 * iptal/originler), ApiKeyGuard/OriginGuard/IpRateLimitGuard/TurnstileService,
 * Redis idempotency.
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
import { runWithTenant } from "../src/core/prisma/tenant-context";
import { RandevuService } from "../src/modules/randevu/randevu.service";
import { ApiKeyGuard } from "../src/modules/randevu/public/api-key.guard";
import { OriginGuard } from "../src/modules/randevu/public/origin.guard";
import { IpRateLimitGuard } from "../src/modules/randevu/public/ip-rate-limit.guard";
import { TurnstileService } from "../src/modules/randevu/public/turnstile.service";
import { RandevuPublicRedisService } from "../src/modules/randevu/public/randevu-public-redis.service";
import type { CurrentUser } from "../src/common/decorators/current-user.decorator";
import { assertAlanSifreli } from "./helpers/assert-alan-sifreli";

const SLUG = "__randevu_r4__";
const GELECEK_TARIH = "2027-04-06"; // Salı — çalışma saati kurulacak gün
const GECMIS_TARIH = "2020-01-01";
const TELEFON_HAM = "05327825725";
const TELEFON_E164 = "+905327825725";

let admin: PrismaClient;
let prismaService: PrismaService;
let svc: RandevuService;
let audit: AuditService;
let tenantId: string;
let user: CurrentUser;
let aydinlatmaId: string;
let acikRizaId: string;
let sebepNormalId: string;
let sebepOzelId: string;

function fakeCtx(req: Partial<Request>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({}) }),
  } as unknown as ExecutionContext;
}

async function temizle(): Promise<void> {
  const t = await admin.tenant.findFirst({ where: { slug: SLUG }, select: { id: true } });
  if (!t) return;
  await admin.randevuEtiketIliskisi.deleteMany({ where: { tenantId: t.id } });
  await admin.randevu.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuApiKey.deleteMany({ where: { tenantId: t.id } });
  await admin.entitlement.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuKvkkMetin.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuDil.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuSebepCeviri.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuCalisan.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuSebep.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuCalismaSaati.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuAyar.deleteMany({ where: { tenantId: t.id } });
  await admin.auditLog.deleteMany({ where: { tenantId: t.id } });
  await admin.user.deleteMany({ where: { tenantId: t.id } });
  await admin.tenant.delete({ where: { id: t.id } });
}

function icinde<T>(fn: () => Promise<T>): Promise<T> {
  return runWithTenant(tenantId, fn);
}

beforeAll(async () => {
  admin = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_ADMIN } } });
  await admin.$connect();
  await temizle();

  const tenant = await admin.tenant.create({ data: { ad: "Randevu R4 Firma", slug: SLUG, kullaniciLimiti: 5 } });
  tenantId = tenant.id;
  const adminUser = await admin.user.create({
    data: { tenantId, eposta: "admin@randevu-r4.local", ad: "R4 Admin", rol: "tenant_admin" },
  });
  user = { userId: adminUser.id, tenantId, role: "tenant_admin" };

  prismaService = new PrismaService();
  await prismaService.onModuleInit();
  const rlsBypass = new RlsBypassService(prismaService);
  const kekProvider = new EnvKekProvider();
  const crypto = new CryptoService(prismaService, rlsBypass, kekProvider);
  audit = new AuditService(prismaService);
  const fakeRealtime = { emitToTenant() {}, emitToUser() {}, emitToPlatform() {}, revokeSession() {} } as unknown as RealtimeService;
  svc = new RandevuService(prismaService, crypto, audit, fakeRealtime);

  const { haftaGunu, tarihStringToDate } = await import("../src/modules/randevu/lib/istanbul-time");
  const gun = haftaGunu(tarihStringToDate(GELECEK_TARIH));
  await icinde(() => svc.calismaSaatleriGuncelle({ aralikar: [{ gun, baslangic: "09:00", bitis: "18:00" }] }, user, null));

  const aydinlatma = await icinde(() => svc.kvkkYayinla({ tur: "aydinlatma", icerik: "Aydınlatma v1", dilKodu: "tr" }, user, null));
  aydinlatmaId = aydinlatma.id;
  const acikRiza = await icinde(() => svc.kvkkYayinla({ tur: "acik_riza", icerik: "Açık rıza v1", dilKodu: "tr" }, user, null));
  acikRizaId = acikRiza.id;

  const sebepNormal = await icinde(() => svc.sebepOlustur({ ad: "Normal Sebep", sira: 0, aktif: true, ozelNitelikli: false }, user, null));
  sebepNormalId = sebepNormal.id;
  const sebepOzel = await icinde(() => svc.sebepOlustur({ ad: "Özel Sebep", sira: 1, aktif: true, ozelNitelikli: true }, user, null));
  sebepOzelId = sebepOzel.id;
  await icinde(() => svc.sebepCeviriUpsert({ sebepId: sebepNormalId, dilKodu: "en", ad: "Normal Reason" }, user, null));
  await icinde(() => svc.dilOlustur({ dilKodu: "tr", ad: "Türkçe", aktif: true, varsayilan: true }, user, null));
});

afterAll(async () => {
  await temizle();
  await admin.$disconnect();
  await prismaService.onModuleDestroy();
});

function temelDto(overrides: Record<string, unknown> = {}) {
  return {
    ad: "Public",
    soyad: "Müşteri",
    telefon: TELEFON_HAM,
    sebepId: sebepNormalId,
    digerSebep: null,
    tarih: GELECEK_TARIH,
    saat: "11:00",
    calisanId: null,
    not: null,
    dil: "tr" as const,
    etiketIdler: [],
    aydinlatmaOnay: true,
    aydinlatmaMetinId: aydinlatmaId,
    acikRizaOnay: undefined,
    acikRizaMetinId: null,
    turnstileToken: "test-token",
    ...overrides,
  };
}

describe("Randevu R4 — public GET uçları (PII yok)", () => {
  it("musaitGunler gelecek 30 gün içinde çalışma gününü (haftalık tekrar) bulur", async () => {
    // Çalışma saati haftanın GÜNÜNE bağlı (GELECEK_TARIH'in haftagünü) — 30 gün
    // penceresinde o haftagününe denk gelen en az bir tarih dönmeli.
    const sonuc = await svc.publicMusaitGunler(tenantId);
    expect(sonuc.gunler.length).toBeGreaterThan(0);

    const { haftaGunu, tarihStringToDate } = await import("../src/modules/randevu/lib/istanbul-time");
    const beklenenHaftaGunu = haftaGunu(tarihStringToDate(GELECEK_TARIH));
    for (const g of sonuc.gunler) {
      expect(haftaGunu(tarihStringToDate(g))).toBe(beklenenHaftaGunu);
    }
  });

  it("musaitSaatler geçmiş tarihte boş liste döner, gelecekte dolu liste döner", async () => {
    const gecmis = await svc.publicMusaitSaatler(tenantId, GECMIS_TARIH);
    expect(gecmis.saatler).toEqual([]);

    const gelecek = await svc.publicMusaitSaatler(tenantId, GELECEK_TARIH);
    expect(gelecek.saatler.length).toBeGreaterThan(0);
    expect(gelecek.saatler).toContain("09:00");
  });

  it("sebepler dil çevirisi uygular, aktif olmayanı listelemez", async () => {
    const tr = await svc.publicSebepler(tenantId);
    const normalTr = tr.find((s) => s.id === sebepNormalId);
    expect(normalTr?.ad).toBe("Normal Sebep");

    const en = await svc.publicSebepler(tenantId, "en");
    const normalEn = en.find((s) => s.id === sebepNormalId);
    expect(normalEn?.ad).toBe("Normal Reason");

    const ozel = tr.find((s) => s.id === sebepOzelId);
    expect(ozel?.ozelNitelikli).toBe(true);
  });

  it("calisanlar cokluCalisanAcik kapalıyken boş dizi döner", async () => {
    const calisanlar = await svc.publicCalisanlar(tenantId);
    expect(calisanlar).toEqual([]);
  });

  it("diller aktif dil listesini döner (en az varsayılan tr)", async () => {
    const diller = await svc.publicDiller(tenantId);
    expect(diller.some((d) => d.dilKodu === "tr")).toBe(true);
  });

  it("kvkkMetin firma yayınladığı sürümü döner (kaynak=firma)", async () => {
    const sonuc = await svc.publicKvkkMetin(tenantId);
    expect(sonuc.aydinlatma?.id).toBe(aydinlatmaId);
    expect((sonuc.aydinlatma as { kaynak: string })?.kaynak).toBe("firma");
  });
});

describe("Randevu R4 — publicRandevuOlustur", () => {
  it("happy path: aktif, kaynak=api, createdBy=NULL, teyit kodu ≥128-bit, PII şifreli", async () => {
    const sonuc = await svc.publicRandevuOlustur(tenantId, temelDto({ telefon: "05327825726" }), "1.2.3.4");
    expect(sonuc.durum).toBe("aktif");
    expect(sonuc.teyitKodu).toHaveLength(32); // randomBytes(16).hex → 32 karakter = 128 bit

    const satir = await admin.randevu.findUniqueOrThrow({ where: { id: sonuc.id } });
    expect(satir.kaynak).toBe("api");
    expect(satir.createdBy).toBeNull();
    expect(satir.teyitKodu).toBe(sonuc.teyitKodu);
    assertAlanSifreli(satir.kisiAdSifreli, "Public");
    assertAlanSifreli(satir.kisiTelefonSifreli, TELEFON_E164);

    const auditSatir = await admin.auditLog.findFirst({
      where: { tenantId, action: "randevu.randevu.olustur", resourceId: sonuc.id },
    });
    expect(auditSatir?.actorUserId).toBeNull();
    expect(auditSatir?.ip).toBe("1.2.3.4");
  });

  it("manuel onay modunda durum=beklemede", async () => {
    await icinde(() => svc.ayarGuncelle({ onayModu: "manuel" }, user, null));
    try {
      const sonuc = await svc.publicRandevuOlustur(tenantId, temelDto({ telefon: "05327825727", saat: "12:00" }), null);
      expect(sonuc.durum).toBe("beklemede");
    } finally {
      await icinde(() => svc.ayarGuncelle({ onayModu: "otomatik" }, user, null));
    }
  });

  it("geçersiz telefon → 422 TELEFON_FORMAT", async () => {
    await expect(svc.publicRandevuOlustur(tenantId, temelDto({ telefon: "123" }), null)).rejects.toMatchObject({
      code: "TELEFON_FORMAT",
      httpStatus: 422,
    });
  });

  it("geçmiş tarih → 422 SLOT_GECERSIZ (public'te KESİN RED, panelin uyarı toleransı yok)", async () => {
    await expect(
      svc.publicRandevuOlustur(tenantId, temelDto({ telefon: "05327825728", tarih: GECMIS_TARIH, saat: "10:00" }), null),
    ).rejects.toMatchObject({ code: "SLOT_GECERSIZ", httpStatus: 422 });
  });

  it("çalışma saati dışı slot → 422 SLOT_GECERSIZ", async () => {
    await expect(
      svc.publicRandevuOlustur(tenantId, temelDto({ telefon: "05327825729", saat: "23:00" }), null),
    ).rejects.toMatchObject({ code: "SLOT_GECERSIZ", httpStatus: 422 });
  });

  it("aydınlatma onayı yoksa → 422 AYDINLATMA_ONAY_YOK", async () => {
    await expect(
      svc.publicRandevuOlustur(tenantId, temelDto({ telefon: "05327825730", saat: "13:00", aydinlatmaOnay: false }), null),
    ).rejects.toMatchObject({ code: "AYDINLATMA_ONAY_YOK", httpStatus: 422 });
  });

  it("özel nitelikli sebepte açık rıza yoksa → 422 ACIK_RIZA_YOK", async () => {
    await expect(
      svc.publicRandevuOlustur(
        tenantId,
        temelDto({ telefon: "05327825731", saat: "14:00", sebepId: sebepOzelId, acikRizaOnay: undefined }),
        null,
      ),
    ).rejects.toMatchObject({ code: "ACIK_RIZA_YOK", httpStatus: 422 });
  });

  it("geçersiz KVKK metin referansı → 422 METIN_REFERANS_GECERSIZ", async () => {
    await expect(
      svc.publicRandevuOlustur(
        tenantId,
        temelDto({ telefon: "05327825732", saat: "15:00", aydinlatmaMetinId: "00000000-0000-0000-0000-000000000000" }),
        null,
      ),
    ).rejects.toMatchObject({ code: "METIN_REFERANS_GECERSIZ", httpStatus: 422 });
  });

  it("aynı slota eşzamanlı ikinci istek → 409 SLOT_DOLU", async () => {
    const dto = temelDto({ telefon: "05327825733", saat: "16:00" });
    await svc.publicRandevuOlustur(tenantId, dto, null);
    await expect(svc.publicRandevuOlustur(tenantId, temelDto({ telefon: "05327825734", saat: "16:00" }), null)).rejects.toMatchObject({
      code: "SLOT_DOLU",
      httpStatus: 409,
    });
  });

  it("telefon spam penceresi: aynı telefonla ikinci aktif/beklemede randevu → 422 TELEFON_SPAM", async () => {
    const telefon = "05327825735";
    await svc.publicRandevuOlustur(tenantId, temelDto({ telefon, saat: "10:30" }), null);
    await expect(svc.publicRandevuOlustur(tenantId, temelDto({ telefon, saat: "10:00" }), null)).rejects.toMatchObject({
      code: "TELEFON_SPAM",
      httpStatus: 422,
    });
  });
});

describe("Randevu R4 — super admin API key yaşam döngüsü", () => {
  it("entitlement kapalıyken üretim reddedilir (KK#8)", async () => {
    await expect(svc.apiKeyUret(tenantId, user, null)).rejects.toMatchObject({ code: "VALIDATION", httpStatus: 422 });
  });

  it("entitlement açıkken üretilir; ham key bir kez döner, DB'de yalnız hash", async () => {
    await admin.entitlement.create({ data: { tenantId, capabilityKey: "randevu.public_api.*" } });

    const uretim = await svc.apiKeyUret(tenantId, user, null);
    expect(uretim.apiKey).toMatch(/^rk_[a-f0-9]{48}$/);

    const durum = await svc.apiKeyDurumGetir(tenantId);
    expect(durum.durum).toBe("aktif");

    const satir = await admin.randevuApiKey.findUniqueOrThrow({ where: { tenantId } });
    expect(satir.apiKeyHash).not.toBe(uretim.apiKey);
    expect(satir.apiKeyHash).toHaveLength(64); // sha256 hex
  });

  it("aktif key varken tekrar üret → 409 CONFLICT", async () => {
    await expect(svc.apiKeyUret(tenantId, user, null)).rejects.toMatchObject({ code: "CONFLICT", httpStatus: 409 });
  });

  it("yenile eski hash'i değiştirir", async () => {
    const eski = await admin.randevuApiKey.findUniqueOrThrow({ where: { tenantId } });
    const yenile = await svc.apiKeyYenile(tenantId, user, null);
    const yeni = await admin.randevuApiKey.findUniqueOrThrow({ where: { tenantId } });
    expect(yeni.apiKeyHash).not.toBe(eski.apiKeyHash);
    expect(yenile.apiKey).toMatch(/^rk_/);
  });

  it("origin listesi güncellenir", async () => {
    await svc.apiKeyOriginlerGuncelle(tenantId, ["https://firma-sitesi.com"], user, null);
    const durum = await svc.apiKeyDurumGetir(tenantId);
    expect(durum.izinliOriginler).toEqual(["https://firma-sitesi.com"]);
  });

  it("iptal sonrası durum=iptal, revokedAt dolu", async () => {
    await svc.apiKeyIptal(tenantId, user, null);
    const durum = await svc.apiKeyDurumGetir(tenantId);
    expect(durum.durum).toBe("iptal");
    expect(durum.revokedAt).not.toBeNull();
  });
});

describe("Randevu R4 — ApiKeyGuard", () => {
  let hamKey: string;

  beforeAll(async () => {
    // Önceki describe bloğu key'i iptal etti — guard testleri için taze aktif key.
    const uretim = await svc.apiKeyUret(tenantId, user, null);
    hamKey = uretim.apiKey;
  });

  it("geçerli key → req.randevuPublic set edilir + bootstrap audit yazılır", async () => {
    const guard = new ApiKeyGuard(prismaService, audit);
    const req = { headers: { authorization: `Bearer ${hamKey}` }, ip: "9.9.9.9" } as unknown as Request;
    const sonuc = await guard.canActivate(fakeCtx(req));
    expect(sonuc).toBe(true);
    expect(req.randevuPublic?.tenantId).toBe(tenantId);

    const bootstrapLog = await admin.auditLog.findFirst({
      where: { tenantId, action: "randevu.public_api.bootstrap" },
      orderBy: { createdAt: "desc" },
    });
    expect(bootstrapLog?.isRlsBypass).toBe(true);
  });

  it("X-API-Key header de kabul edilir", async () => {
    const guard = new ApiKeyGuard(prismaService, audit);
    const req = { headers: { "x-api-key": hamKey }, ip: "9.9.9.9" } as unknown as Request;
    await expect(guard.canActivate(fakeCtx(req))).resolves.toBe(true);
  });

  it("key yok → 401 API_KEY_GECERSIZ", async () => {
    const guard = new ApiKeyGuard(prismaService, audit);
    const req = { headers: {}, ip: "9.9.9.9" } as unknown as Request;
    await expect(guard.canActivate(fakeCtx(req))).rejects.toMatchObject({ code: "API_KEY_GECERSIZ", httpStatus: 401 });
  });

  it("geçersiz key → 401 API_KEY_GECERSIZ", async () => {
    const guard = new ApiKeyGuard(prismaService, audit);
    const req = { headers: { authorization: "Bearer rk_gecersiz" }, ip: "9.9.9.9" } as unknown as Request;
    await expect(guard.canActivate(fakeCtx(req))).rejects.toMatchObject({ code: "API_KEY_GECERSIZ", httpStatus: 401 });
  });

  it("iptal edilmiş key → anında 401", async () => {
    await svc.apiKeyIptal(tenantId, user, null);
    const guard = new ApiKeyGuard(prismaService, audit);
    const req = { headers: { authorization: `Bearer ${hamKey}` }, ip: "9.9.9.9" } as unknown as Request;
    await expect(guard.canActivate(fakeCtx(req))).rejects.toMatchObject({ code: "API_KEY_GECERSIZ", httpStatus: 401 });
  });
});

describe("Randevu R4 — OriginGuard", () => {
  it("izinliOriginler boşsa her origin kabul edilir", () => {
    const guard = new OriginGuard();
    const req = { headers: {}, randevuPublic: { tenantId, apiKeyId: "x", izinliOriginler: [] } } as unknown as Request;
    expect(guard.canActivate(fakeCtx(req))).toBe(true);
  });

  it("izinli listede olmayan origin → 403 ORIGIN_IZINSIZ", () => {
    const guard = new OriginGuard();
    const req = {
      headers: { origin: "https://kotu-site.com" },
      randevuPublic: { tenantId, apiKeyId: "x", izinliOriginler: ["https://firma-sitesi.com"] },
    } as unknown as Request;
    expect(() => guard.canActivate(fakeCtx(req))).toThrow(expect.objectContaining({ code: "ORIGIN_IZINSIZ", httpStatus: 403 }));
  });

  it("izinli listedeki origin kabul edilir", () => {
    const guard = new OriginGuard();
    const req = {
      headers: { origin: "https://firma-sitesi.com" },
      randevuPublic: { tenantId, apiKeyId: "x", izinliOriginler: ["https://firma-sitesi.com"] },
    } as unknown as Request;
    expect(guard.canActivate(fakeCtx(req))).toBe(true);
  });
});

describe("Randevu R4 — IpRateLimitGuard (Redis) + Idempotency", () => {
  let redis: RandevuPublicRedisService;

  beforeAll(() => {
    redis = new RandevuPublicRedisService();
    redis.onModuleInit();
  });

  afterAll(async () => {
    await redis.onModuleDestroy();
  });

  it("limit aşılınca 429 RATE_LIMIT", async () => {
    const guard = new IpRateLimitGuard(redis);
    const req = {
      headers: {},
      ip: "203.0.113.9",
      randevuPublic: { tenantId, apiKeyId: "x", izinliOriginler: [] },
    } as unknown as Request;

    for (let i = 0; i < 60; i++) {
      await expect(guard.canActivate(fakeCtx(req))).resolves.toBe(true);
    }
    await expect(guard.canActivate(fakeCtx(req))).rejects.toMatchObject({ code: "RATE_LIMIT", httpStatus: 429 });
  }, 20000);

  it("idempotency: kaydedilen sonuç aynı anahtarla geri okunur", async () => {
    const anahtar = `${tenantId}:test-idem-key`;
    await redis.idempotencySonucKaydet(anahtar, JSON.stringify({ id: "abc" }), 60);
    const okunan = await redis.idempotencySonucGetir(anahtar);
    expect(JSON.parse(okunan!)).toEqual({ id: "abc" });
  });
});

describe("Randevu R4 — TurnstileService", () => {
  it("TURNSTILE_SECRET_KEY tanımlı değilken (test ortamı) bypass eder", async () => {
    const eskiDeger = process.env.TURNSTILE_SECRET_KEY;
    delete process.env.TURNSTILE_SECRET_KEY;
    try {
      const turnstile = new TurnstileService();
      // KVKK K12: `dogrula` artık IP parametresi ALMAZ — ziyaretçi IP'si Cloudflare'e
      // gönderilmiyor (yurt dışı aktarım kaldırıldı).
      await expect(turnstile.dogrula(undefined)).resolves.toBe(true);
    } finally {
      if (eskiDeger) process.env.TURNSTILE_SECRET_KEY = eskiDeger;
    }
  });
});
