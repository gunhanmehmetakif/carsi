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
import { AbilityService } from "../src/common/ability.service";
import type { PrismaService } from "../src/core/prisma/prisma.service";
import type { CurrentUser } from "../src/common/decorators/current-user.decorator";

const SLUG = "__ability_test__";
/** Bu spec'in kendi modülü — gerçek 'qr' modül satırına dokunmamak için. */
const TEST_MODUL_ID = "abtest";

let base: PrismaClient;
let admin: PrismaClient;
let tenantId: string;
let userId: string;
let adminUserId: string;

/** Test verisini (bu spec'e ait) bypass rolüyle temizle. */
async function temizle(): Promise<void> {
  const tenant = await admin.tenant.findUnique({ where: { slug: SLUG } });
  if (tenant) {
    await admin.tenantModule.deleteMany({ where: { tenantId: tenant.id } });
    await admin.grant.deleteMany({ where: { tenantId: tenant.id } });
    await admin.entitlement.deleteMany({ where: { tenantId: tenant.id } });
    await admin.user.deleteMany({ where: { tenantId: tenant.id } });
    await admin.tenant.deleteMany({ where: { id: tenant.id } });
  }
  await admin.module.deleteMany({ where: { id: TEST_MODUL_ID } });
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

/**
 * GERÇEK AbilityService — sahte PrismaService ile.
 *
 * Yukarıdaki `effectiveCan*` yardımcıları servisin mantığını YENİDEN YAZAR (dışa dönük
 * eşdeğerlik testi). Modül durumu kapısı (gizli/silindi/donduruldu) için bu yeterli
 * değildir: kuralın kendisini test etmek isteriz, kopyasını değil. Bu yüzden servisin
 * KENDİSİ örneklenir; tek ihtiyacı olan `forCurrentTenant()`, testin RLS'li tenant
 * istemcisini döndürür (uygulamadaki ile birebir aynı uzantı).
 */
function abilityService(): AbilityService {
  const prismaStub = {
    forCurrentTenant: () => createTenantClient(base, tenantId),
  } as unknown as PrismaService;
  return new AbilityService(prismaStub);
}

const tenantUser = (): CurrentUser =>
  ({ userId, tenantId, role: "tenant_user" }) as CurrentUser;
const tenantAdmin = (): CurrentUser =>
  ({ userId: adminUserId, tenantId, role: "tenant_admin" }) as CurrentUser;

/** Firmanın bu modüldeki durumunu kur (tenant_module upsert). */
async function modulDurumuKur(
  durum: "aktif" | "donduruldu" | "gizli" | "silindi",
): Promise<void> {
  await admin.tenantModule.upsert({
    where: { tenantId_moduleId: { tenantId, moduleId: TEST_MODUL_ID } },
    create: { tenantId, moduleId: TEST_MODUL_ID, durum },
    update: { durum },
  });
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

  // Modül durumu testleri için kendi modül satırımız (tenant_module → module FK).
  await admin.module.create({
    data: { id: TEST_MODUL_ID, ad: "Ability Test Modülü" },
  });
});

afterAll(async () => {
  await temizle();
  await base.$disconnect();
  await admin.$disconnect();
});

afterEach(async () => {
  // Her test kendi entitlement/grant/modül-durumu kurgusunu izole etsin (tenant/user kalır).
  await admin.tenantModule.deleteMany({ where: { tenantId } });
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

/**
 * Modül durumu kapısı (MODULE-STANDARD §1.4) — Entitlement ∩ Grant'ın ÜSTÜNDE.
 *
 * Buradaki testler GERÇEK `AbilityService`i çağırır (yukarıdaki blok gibi mantığı
 * yeniden yazmaz): kuralın kendisi test edilir.
 *
 *   gizli / silindi → modülün hiçbir capability'si geçmez (403) ve capability listesinden düşer
 *   donduruldu     → salt-okunur: okuma geçer, yazma reddedilir
 *   aktif / satır yok → kısıt yok (mevcut davranış birebir korunur — regresyon yok)
 */
describe("Modül durumu kapısı — tenant_module.durum (MODULE-STANDARD §1.4)", () => {
  const OKUMA = `${TEST_MODUL_ID}.kayit.goruntule`;
  const YAZMA = `${TEST_MODUL_ID}.kayit.olustur`;

  /** tenant_user'a hem okuma hem yazma yetkisi ver (durum kapısı yalıtılsın). */
  async function tamYetkiVer(): Promise<void> {
    await admin.entitlement.create({
      data: { tenantId, capabilityKey: `${TEST_MODUL_ID}.*` },
    });
    await admin.grant.createMany({
      data: [
        { tenantId, userId, capabilityKey: OKUMA },
        { tenantId, userId, capabilityKey: YAZMA },
      ],
    });
  }

  it("aktif modül → hem okuma hem yazma geçer (regresyon yok)", async () => {
    await tamYetkiVer();
    await modulDurumuKur("aktif");
    const ability = abilityService();

    expect(await ability.can(tenantUser(), OKUMA)).toBe(true);
    expect(await ability.can(tenantUser(), YAZMA)).toBe(true);
    expect(await ability.hasModul(tenantUser(), TEST_MODUL_ID)).toBe(true);
  });

  it("tenant_module satırı YOK → kısıt yok (modül aktif sayılır; kapı entitlement'tır)", async () => {
    await tamYetkiVer();
    // Bilinçli olarak tenant_module satırı oluşturulmuyor.
    const ability = abilityService();

    expect(await ability.can(tenantUser(), YAZMA)).toBe(true);
    expect(await ability.hasModul(tenantUser(), TEST_MODUL_ID)).toBe(true);
  });

  it("donduruldu → okuma geçer, YAZMA reddedilir (salt-okunur)", async () => {
    await tamYetkiVer();
    await modulDurumuKur("donduruldu");
    const ability = abilityService();

    expect(await ability.can(tenantUser(), OKUMA)).toBe(true);
    expect(await ability.can(tenantUser(), YAZMA)).toBe(false);

    // Hub görünür kalmalı — kullanıcı verisini okuyabilmeli.
    expect(await ability.hasModul(tenantUser(), TEST_MODUL_ID)).toBe(true);

    // Modül, salt-okunur listesinde bildirilir (istemci yazma butonlarını gizlesin diye).
    expect(await ability.dondurulmusModuller(tenantUser())).toContain(TEST_MODUL_ID);

    // Okuma capability'si listede KALIR (okuma sayfaları görünmeli).
    const efektif = await ability.getEffectiveCapabilities(tenantUser());
    expect(efektif).toContain(OKUMA);
  });

  it("donduruldu → tenant_admin de yazamaz (grant muafiyeti durum kapısını AŞMAZ)", async () => {
    await admin.entitlement.create({
      data: { tenantId, capabilityKey: `${TEST_MODUL_ID}.*` },
    });
    await modulDurumuKur("donduruldu");
    const ability = abilityService();

    // tenant_admin grant'tan muaftır ama modül durumundan muaf DEĞİLDİR.
    expect(await ability.can(tenantAdmin(), OKUMA)).toBe(true);
    expect(await ability.can(tenantAdmin(), YAZMA)).toBe(false);
  });

  it("gizli → hiçbir capability geçmez, modül capability listesinden düşer (403)", async () => {
    await tamYetkiVer();
    await modulDurumuKur("gizli");
    const ability = abilityService();

    expect(await ability.can(tenantUser(), OKUMA)).toBe(false);
    expect(await ability.can(tenantUser(), YAZMA)).toBe(false);

    // Hub 403 vermeli — modül kullanıcı için hiç yok.
    expect(await ability.hasModul(tenantUser(), TEST_MODUL_ID)).toBe(false);

    // /me/abilities bu modülü HİÇ göndermemeli → sidebar'da DOM'a basılmaz.
    const efektif = await ability.getEffectiveCapabilities(tenantUser());
    expect(efektif.some((c) => c.startsWith(`${TEST_MODUL_ID}.`))).toBe(false);

    // Gizli modül "salt-okunur" değildir — o listede de yer almaz.
    expect(await ability.dondurulmusModuller(tenantUser())).not.toContain(
      TEST_MODUL_ID,
    );
  });

  it("silindi → gizli ile aynı: tüm erişim kapalı", async () => {
    await tamYetkiVer();
    await modulDurumuKur("silindi");
    const ability = abilityService();

    expect(await ability.can(tenantUser(), OKUMA)).toBe(false);
    expect(await ability.can(tenantUser(), YAZMA)).toBe(false);
    expect(await ability.hasModul(tenantUser(), TEST_MODUL_ID)).toBe(false);
  });

  it("bir modülün dondurulması BAŞKA modülü etkilemez (kapı modül bazlıdır)", async () => {
    await tamYetkiVer();
    await admin.entitlement.create({ data: { tenantId, capabilityKey: "qr.*" } });
    await admin.grant.create({
      data: { tenantId, userId, capabilityKey: "qr.urun.olustur" },
    });
    await modulDurumuKur("donduruldu");
    const ability = abilityService();

    expect(await ability.can(tenantUser(), YAZMA)).toBe(false); // dondurulmuş modül
    expect(await ability.can(tenantUser(), "qr.urun.olustur")).toBe(true); // dokunulmamış modül
  });
});
