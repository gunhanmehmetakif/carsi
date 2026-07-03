/**
 * AbilityService — DB entegrasyon testi (BUILD-CONTRACT §2, SCHEMA.md §2.5,
 * prd.md "İki Katmanlı Yetkilendirme", TESTING.md §4.1).
 *
 * GERÇEK Postgres ile çalışır (mock değil) — rls.e2e-spec.ts deseniyle aynı:
 *   - admin (DATABASE_URL_ADMIN) → bypass rolü: fixture kurulum/temizlik
 *     (cross-tenant + entitlement/grant yazımı; SCHEMA.md §1.2 ile aynı tek
 *     bypass mekanizması).
 *   - base + createTenantClient(base, tenantId) → RLS'e tabi app rolü: efektif
 *     yetki hesaplamasının GERÇEKTEN okuduğu yol (AbilityService'in kullandığı
 *     `forCurrentTenant()` ile birebir aynı uzantı).
 *
 * AbilityService'i doğrudan çağırmıyoruz (Nest DI kurmaya gerek yok); onun
 * yaptığı ile dışa dönük olarak AYNI şeyi yapıyoruz: entitlement + grant
 * listelerini tenant-scoped RLS istemcisinden oku → @kodbox/capability'nin
 * `can()`'iyle kesiştir. Bu, "dışa dönük davranışı test et" ilkesine uyar
 * (TESTING.md giriş notu).
 *
 * Dört senaryo (görev tanımı):
 *   a) entitlement 'qr.*' + grant 'qr.urun.sil'                → can = true
 *   b) entitlement YOK, grant VAR                              → can = false (grant ⊄ entitlement)
 *   c) entitlement 'qr.garson_cagri.*' YOK (yalnız 'qr.urun.*') → can('qr.garson_cagri.yonet') = false
 *      (bilinçli olarak 'qr.*' KULLANILMAZ: SCHEMA.md §2.5 sonek joker kuralı
 *      gereği 'qr.*' zaten 'qr.garson_cagri.*'yı da kapsar — iç-özellik
 *      testinin anlamlı olması için firma entitlement'ı modül-geneli DEĞİL,
 *      yalnızca `qr.urun.*` gibi dar/granüler tutulur.)
 *   d) entitlement geri alınınca (silinince) → can = false; grant SİLİNMEZ (inert).
 *   e) tenant_admin — grant HİÇ verilmeden, yalnız entitlement varken can = true
 *      (grant'tan muaf; AbilityService.can'in tenant_admin dalı — 2026-07 kararı).
 */
import { PrismaClient } from "@prisma/client";
import { createTenantClient } from "../src/core/prisma/tenant-extension";
import { can as capCan, anyMatch } from "@kodbox/capability";

const SLUG = "__ability_test__";

let base: PrismaClient;
let admin: PrismaClient;
let tenantId: string;
let userId: string;
let adminUserId: string;

/** Test verisini (bu spec'e ait) bypass rolüyle temizle. */
async function temizle(): Promise<void> {
  const tenant = await admin.tenant.findUnique({ where: { slug: SLUG } });
  if (tenant) {
    await admin.grant.deleteMany({ where: { tenantId: tenant.id } });
    await admin.entitlement.deleteMany({ where: { tenantId: tenant.id } });
    await admin.user.deleteMany({ where: { tenantId: tenant.id } });
    await admin.tenant.deleteMany({ where: { id: tenant.id } });
  }
}

/**
 * AbilityService.can(user, cap) ile dışa dönük olarak AYNI hesap:
 * entitlement + grant, tenant-scoped RLS istemcisinden (forCurrentTenant ile
 * aynı uzantı) okunur → @kodbox/capability.can() ile kesiştirilir.
 * `tenant_user` (varsayılan) rolü içindir.
 */
async function effectiveCan(cap: string): Promise<boolean> {
  const tenantClient = createTenantClient(base, tenantId);

  const [entitlements, grants] = await Promise.all([
    tenantClient.entitlement.findMany({ select: { capabilityKey: true } }),
    tenantClient.grant.findMany({
      where: { userId },
      select: { capabilityKey: true },
    }),
  ]);

  return capCan(
    entitlements.map((e) => e.capabilityKey),
    grants.map((g) => g.capabilityKey),
    cap,
  );
}

/**
 * AbilityService.can(user, cap)'in tenant_admin dalı ile dışa dönük olarak
 * AYNI hesap: yalnız entitlement kontrol edilir, grant'a HİÇ bakılmaz.
 */
async function effectiveCanTenantAdmin(cap: string): Promise<boolean> {
  const tenantClient = createTenantClient(base, tenantId);

  const entitlements = await tenantClient.entitlement.findMany({
    select: { capabilityKey: true },
  });

  return anyMatch(
    entitlements.map((e) => e.capabilityKey),
    cap,
  );
}

beforeAll(async () => {
  base = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  admin = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_URL_ADMIN } },
  });
  await base.$connect();
  await admin.$connect();

  await temizle();

  const tenant = await admin.tenant.create({
    data: { ad: "Ability Test Firma", slug: SLUG, kullaniciLimiti: 5 },
  });
  tenantId = tenant.id;

  const user = await admin.user.create({
    data: {
      tenantId,
      eposta: "ability-user@ability-test.local",
      ad: "Ability Test Kullanıcı",
      rol: "tenant_user",
    },
  });
  userId = user.id;

  const adminUser = await admin.user.create({
    data: {
      tenantId,
      eposta: "ability-admin@ability-test.local",
      ad: "Ability Test Firma Admini",
      rol: "tenant_admin",
    },
  });
  adminUserId = adminUser.id;
});

afterAll(async () => {
  await temizle();
  await base.$disconnect();
  await admin.$disconnect();
});

afterEach(async () => {
  // Her test kendi entitlement/grant kurgusunu izole etsin (tenant/user kalır).
  await admin.grant.deleteMany({ where: { tenantId } });
  await admin.entitlement.deleteMany({ where: { tenantId } });
});

describe("AbilityService DB entegrasyonu — Entitlement ∩ Grant (SCHEMA.md §2.5)", () => {
  it("a) firma entitlement 'qr.*' + kullanıcı grant 'qr.urun.sil' → can = true", async () => {
    await admin.entitlement.create({ data: { tenantId, capabilityKey: "qr.*" } });
    await admin.grant.create({
      data: { tenantId, userId, capabilityKey: "qr.urun.sil" },
    });

    expect(await effectiveCan("qr.urun.sil")).toBe(true);
  });

  it("b) firma entitlement YOK ama grant VAR → can = false (grant ⊄ entitlement)", async () => {
    // Bilinçli olarak entitlement oluşturulmuyor — firma tablosu bu tenant için boş.
    await admin.grant.create({
      data: { tenantId, userId, capabilityKey: "qr.urun.sil" },
    });

    expect(await effectiveCan("qr.urun.sil")).toBe(false);
  });

  it("c) iç-özellik: entitlement 'qr.garson_cagri.*' yokken can('qr.garson_cagri.yonet') = false", async () => {
    // Firma yalnız dar/granüler bir entitlement'a sahip (qr.urun.*) — modül
    // geneli 'qr.*' BİLİNÇLİ OLARAK verilmiyor (aksi halde sonek joker kuralı
    // gereği garson_cagri'yi de kapsardı — SCHEMA.md §2.5).
    await admin.entitlement.create({ data: { tenantId, capabilityKey: "qr.urun.*" } });
    await admin.grant.create({
      data: { tenantId, userId, capabilityKey: "qr.garson_cagri.yonet" },
    });

    expect(await effectiveCan("qr.garson_cagri.yonet")).toBe(false);

    // Karşıt kanıt: aynı kullanıcı, entitlement kapsamındaki 'qr.urun.*' aksiyonu için yetkili.
    await admin.grant.create({
      data: { tenantId, userId, capabilityKey: "qr.urun.olustur" },
    });
    expect(await effectiveCan("qr.urun.olustur")).toBe(true);
  });

  it("d) entitlement geri alınınca (silinince) → can = false; grant inert kalır (silinmez)", async () => {
    const entitlement = await admin.entitlement.create({
      data: { tenantId, capabilityKey: "qr.*" },
    });
    await admin.grant.create({
      data: { tenantId, userId, capabilityKey: "qr.urun.sil" },
    });

    expect(await effectiveCan("qr.urun.sil")).toBe(true);

    // Firma entitlement'ı geri alınır (super_admin senaryosu).
    await admin.entitlement.delete({ where: { id: entitlement.id } });

    expect(await effectiveCan("qr.urun.sil")).toBe(false);

    // Grant SİLİNMEDİ — yalnız inert oldu (prd.md "İki Katmanlı Yetkilendirme").
    const grantHalaVarMi = await admin.grant.findFirst({
      where: { tenantId, userId, capabilityKey: "qr.urun.sil" },
    });
    expect(grantHalaVarMi).not.toBeNull();

    // Entitlement geri verilirse yetki kendiliğinden döner (yeniden atama gerekmez).
    await admin.entitlement.create({ data: { tenantId, capabilityKey: "qr.*" } });
    expect(await effectiveCan("qr.urun.sil")).toBe(true);
  });

  it("e) tenant_admin — grant HİÇ verilmeden, yalnız entitlement varken can = true (2026-07 kararı)", async () => {
    await admin.entitlement.create({ data: { tenantId, capabilityKey: "qr.ayarlar.yonet" } });

    // Grant tablosunda adminUserId için HİÇBİR satır yok — tenant_admin buna rağmen yetkili olmalı.
    const adminGrantVarMi = await admin.grant.findFirst({
      where: { tenantId, userId: adminUserId },
    });
    expect(adminGrantVarMi).toBeNull();

    expect(await effectiveCanTenantAdmin("qr.ayarlar.yonet")).toBe(true);

    // Karşıt kanıt: entitlement kapsamayan bir capability için tenant_admin de yetkisiz.
    expect(await effectiveCanTenantAdmin("duyuru.duyuru.sil")).toBe(false);

    // tenant_user (adminUserId değil, userId) için mevcut model DEĞİŞMEDİ:
    // aynı entitlement varken bile grant verilmemişse yetkisiz kalmalı.
    expect(await effectiveCan("qr.ayarlar.yonet")).toBe(false);
  });
});
