/**
 * Modül Dış API'leri (MODULE-STANDARD §1.19) — `FirmaModulApiService` testleri.
 * randevu-r4-public.e2e-spec.ts ile aynı felsefe: GERÇEK Postgres, Nest DI'sız
 * doğrudan örnekleme (bu kod tabanında HTTP/supertest e2e emsali yok).
 *
 * Kapsam: manifest+provider birleşimi (`apiListesi`), dış API ilan etmeyen
 * modülde boş liste, provider bağlanmamış modülde fail-fast 404, origin
 * desteklemeyen API'de 422, `RandevuApiProvider` üzerinden gerçek delegasyon
 * (entitlement kapısı KK#8, 409 aktif-key-var, yenile/iptal, origin regex).
 *
 * `RandevuService.apiKey*` metotlarının kendi iş mantığı zaten
 * randevu-r4-public.e2e-spec.ts'te kapsamlı test edilmiş — burada TEKRAR
 * edilmez; yalnız `FirmaModulApiService` → `RandevuApiProvider` → servis
 * zincirinin doğru bağlandığı ve core'un kendi sorumluluklarının (manifest
 * birleşimi, guard'lar, origin-destek kontrolü) doğru çalıştığı doğrulanır.
 */
import { PrismaClient } from "@prisma/client";
import { PrismaService } from "../src/core/prisma/prisma.service";
import { CryptoService } from "../src/core/crypto/crypto.service";
import { RlsBypassService } from "../src/core/tenant/rls-bypass.service";
import { EnvKekProvider } from "../src/core/crypto/kek-provider";
import { AuditService } from "../src/common/audit.service";
import { RealtimeService } from "../src/core/realtime/realtime.service";
import { RandevuService } from "../src/modules/randevu/randevu.service";
import { RandevuApiProvider } from "../src/modules/randevu/randevu-api.provider";
import { FirmaModulApiService } from "../src/core/platform/firmalar/firma-modul-api.service";
import { registeredModules } from "../src/core/modules/registered-modules";
import { ModulApiOriginlerSchema } from "../src/core/platform/firmalar/dto/firmalar.zod";
import type { ModulApiProvider } from "@kodbox/module-contract";
import type { ModulesRegistryService } from "../src/core/modules/modules-registry.service";

const SLUG = "__firma_modul_api__";

let admin: PrismaClient;
let prismaService: PrismaService;
let audit: AuditService;
let tenantId: string;
let actorUserId: string;
let apiService: FirmaModulApiService;

/** Gerçek `getManifests()` davranışını taklit eden sahte registry — DB bağımlılığı yok. */
const fakeModulesRegistry = { getManifests: () => registeredModules } as unknown as ModulesRegistryService;

async function temizle(): Promise<void> {
  const t = await admin.tenant.findFirst({ where: { slug: SLUG }, select: { id: true } });
  if (!t) return;
  await admin.randevuApiKey.deleteMany({ where: { tenantId: t.id } });
  await admin.entitlement.deleteMany({ where: { tenantId: t.id } });
  await admin.auditLog.deleteMany({ where: { tenantId: t.id } });
  await admin.user.deleteMany({ where: { tenantId: t.id } });
  await admin.tenant.delete({ where: { id: t.id } });
}

beforeAll(async () => {
  admin = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_ADMIN } } });
  await admin.$connect();
  await temizle();

  const tenant = await admin.tenant.create({ data: { ad: "Firma Modül API Test", slug: SLUG, kullaniciLimiti: 5 } });
  tenantId = tenant.id;
  const adminUser = await admin.user.create({
    data: { tenantId, eposta: "admin@firma-modul-api.local", ad: "Test Admin", rol: "tenant_admin" },
  });
  actorUserId = adminUser.id;

  prismaService = new PrismaService();
  await prismaService.onModuleInit();
  const rlsBypass = new RlsBypassService(prismaService);
  const kekProvider = new EnvKekProvider();
  const crypto = new CryptoService(prismaService, rlsBypass, kekProvider);
  audit = new AuditService(prismaService);
  const fakeRealtime = { emitToTenant() {}, emitToUser() {}, emitToPlatform() {}, revokeSession() {} } as unknown as RealtimeService;
  const randevuService = new RandevuService(prismaService, crypto, audit, fakeRealtime);
  const randevuApiProvider = new RandevuApiProvider(randevuService);

  apiService = new FirmaModulApiService(prismaService, audit, fakeModulesRegistry, [randevuApiProvider]);
});

afterAll(async () => {
  await temizle();
  await admin.$disconnect();
});

describe("FirmaModulApiService — §1.19 Modül Dış API'leri", () => {
  it("dış API ilan etmeyen modülde (qr) boş liste döner — hata değil", async () => {
    const sonuc = await apiService.apiListesi(tenantId, "qr", actorUserId);
    expect(sonuc.apiler).toEqual([]);
  });

  it("bilinmeyen modülde 404 döner", async () => {
    await expect(apiService.apiListesi(tenantId, "yok-boyle-modul", actorUserId)).rejects.toMatchObject({
      code: "NOT_FOUND",
      httpStatus: 404,
    });
  });

  it("randevu — ilan + canlı durum birleşimi (henüz üretilmemiş → 'yok')", async () => {
    const sonuc = await apiService.apiListesi(tenantId, "randevu", actorUserId);
    // v-n8n: randevu artık İKİ dış API ilan eder (public + n8n — prd-randevu-n8n.md §4.4).
    expect(sonuc.apiler).toHaveLength(2);
    expect(sonuc.apiler.find((a) => a.apiId === "public")).toMatchObject({
      id: "public",
      apiId: "public",
      ad: "Public Randevu API",
      originDestekli: true,
      durum: "yok",
    });
    expect(sonuc.apiler.find((a) => a.apiId === "n8n")).toMatchObject({
      id: "n8n",
      apiId: "n8n",
      ad: "n8n Otomasyon API",
      originDestekli: false,
      durum: "yok",
    });
  });

  it("provider bağlanmamış modülde (manifest ilan ediyor ama sağlayıcı yok) mutasyon fail-fast 404 verir", async () => {
    const providerSizServis = new FirmaModulApiService(prismaService, audit, fakeModulesRegistry, []);
    await expect(
      providerSizServis.uret(tenantId, "randevu", "public", actorUserId, null),
    ).rejects.toMatchObject({ code: "NOT_FOUND", httpStatus: 404 });
  });

  it("bilinmeyen apiId 404 verir", async () => {
    await expect(
      apiService.uret(tenantId, "randevu", "yok-boyle-api", actorUserId, null),
    ).rejects.toMatchObject({ code: "NOT_FOUND", httpStatus: 404 });
  });

  it("entitlement kapalıyken üretim reddedilir (KK#8 — RandevuApiProvider delegasyonu)", async () => {
    await expect(apiService.uret(tenantId, "randevu", "public", actorUserId, null)).rejects.toMatchObject({
      code: "VALIDATION",
      httpStatus: 422,
    });
  });

  it("entitlement açıkken üretilir; ham anahtar bir kez döner, liste 'aktif' gösterir", async () => {
    await admin.entitlement.create({ data: { tenantId, capabilityKey: "randevu.public_api.*" } });

    const uretim = await apiService.uret(tenantId, "randevu", "public", actorUserId, null);
    expect(uretim.apiKey).toMatch(/^rk_[a-f0-9]{48}$/);

    const sonuc = await apiService.apiListesi(tenantId, "randevu", actorUserId);
    expect(sonuc.apiler.find((a) => a.apiId === "public")).toMatchObject({ durum: "aktif", maskeliAnahtar: null });
  });

  it("aktif anahtar varken tekrar üret → 409 CONFLICT (delegasyon)", async () => {
    await expect(apiService.uret(tenantId, "randevu", "public", actorUserId, null)).rejects.toMatchObject({
      code: "CONFLICT",
      httpStatus: 409,
    });
  });

  it("yenile eski hash'i değiştirir", async () => {
    const eski = await admin.randevuApiKey.findUniqueOrThrow({ where: { tenantId } });
    const yenile = await apiService.yenile(tenantId, "randevu", "public", actorUserId, null);
    expect(yenile.apiKey).toMatch(/^rk_/);
    const yeni = await admin.randevuApiKey.findUniqueOrThrow({ where: { tenantId } });
    expect(yeni.apiKeyHash).not.toBe(eski.apiKeyHash);
  });

  it("origin listesi güncellenir", async () => {
    const durum = await apiService.originlerGuncelle(
      tenantId,
      "randevu",
      "public",
      ["https://firma-sitesi.com"],
      actorUserId,
      null,
    );
    expect(durum.izinliOriginler).toEqual(["https://firma-sitesi.com"]);
  });

  it("iptal eder — durum 'iptal' olur", async () => {
    const sonuc = await apiService.iptal(tenantId, "randevu", "public", actorUserId, null);
    expect(sonuc).toEqual({ iptal: true });

    const durum = await apiService.apiListesi(tenantId, "randevu", actorUserId);
    expect(durum.apiler[0].durum).toBe("iptal");
  });

  it("origin desteklemeyen (originDestekli:false) API'de 422 verir", async () => {
    const sahteManifestRegistry = {
      getManifests: () => [
        {
          ...registeredModules.find((m) => m.id === "randevu")!,
          firmaModulApiler: [
            { id: "public", ad: "Public Randevu API", originDestekli: false },
          ],
        },
      ],
    } as unknown as ModulesRegistryService;
    const sahteServis = new FirmaModulApiService(prismaService, audit, sahteManifestRegistry, [
      new RandevuApiProvider(new RandevuService(prismaService, {} as CryptoService, audit, {} as RealtimeService)),
    ]);

    await expect(
      sahteServis.originlerGuncelle(tenantId, "randevu", "public", ["https://x.com"], actorUserId, null),
    ).rejects.toMatchObject({ code: "VALIDATION", httpStatus: 422 });
  });
});

describe("ModulApiOriginlerSchema — kablo seviyesi doğrulama (§1.19)", () => {
  it("geçerli origin listesini kabul eder", () => {
    const sonuc = ModulApiOriginlerSchema.safeParse({ izinliOriginler: ["https://firma.com", "http://localhost:3000"] });
    expect(sonuc.success).toBe(true);
  });

  it("geçersiz origin formatını reddeder", () => {
    const sonuc = ModulApiOriginlerSchema.safeParse({ izinliOriginler: ["ftp://firma.com"] });
    expect(sonuc.success).toBe(false);
  });

  it("20'den fazla origin'i reddeder", () => {
    const originler = Array.from({ length: 21 }, (_, i) => `https://firma-${i}.com`);
    const sonuc = ModulApiOriginlerSchema.safeParse({ izinliOriginler: originler });
    expect(sonuc.success).toBe(false);
  });
});
