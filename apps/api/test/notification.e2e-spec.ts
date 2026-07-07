/**
 * Bildirim Çekirdek Servisi — Faz A izolasyon testleri
 * (MODULE-STANDARD §2.9, TESTING.md; SCHEMA.md §3.7-3.9, BACKEND.md §5.5-5.6).
 *
 * GERÇEK Postgres ile çalışır (mock değil), rls.e2e-spec.ts deseniyle:
 *   - base  (DATABASE_URL)        → RLS'e tabi app rolü
 *   - admin (DATABASE_URL_ADMIN)  → BYPASSRLS rolü (seed/temizlik)
 *
 * NotificationService doğrudan örneklenir (Nest DI'sız, ability.e2e-spec felsefesi):
 *   - prisma  = { forTenant(id) → createTenantClient(base, id) } (RLS'e tabi)
 *   - realtime = emitToUser çağrılarını kaydeden sahte
 *
 * Kapsam:
 *   A) Tenant izolasyonu — A'nın bildirim/receipt'i B'ye görünmez (RLS).
 *   B) RLS fail-closed — tenant set edilmeden 0 satır.
 *   C) Kişi izolasyonu (servis katmanı) — kullanıcı yalnız kendi receipt'ini görür;
 *      başkasının bildirimini markRead → 404.
 *   D) Capability fan-out — tenant_admin (grant-muaf) + grant'lı tenant_user alır;
 *      grant'sız user ve diğer tenant almaz.
 *   E) Realtime — emitToUser hedef her kullanıcı için "notification.yeni" ile çağrılır.
 */
import { PrismaClient } from "@prisma/client";
import { createTenantClient } from "../src/core/prisma/tenant-extension";
import { NotificationService } from "../src/core/notifications/notification.service";

const SLUG_A = "__notif_a__";
const SLUG_B = "__notif_b__";
const CAP = "bildirim.test.al";
const CAP_PATTERN = "bildirim.test.*";

let base: PrismaClient;
let admin: PrismaClient;

let tenantA: string;
let tenantB: string;
let aAdmin: string; // tenant_admin (grant'tan muaf)
let aUserGrant: string; // tenant_user + grant → yetkili
let aUserNoGrant: string; // tenant_user, grant yok → yetkisiz
let bAdmin: string; // farklı tenant

// emitToUser çağrılarını kaydeden sahte realtime.
const emitKayitlari: Array<{ userId: string; event: string; payload: unknown }> = [];
const fakeRealtime = {
  emitToUser(userId: string, event: string, payload: unknown) {
    emitKayitlari.push({ userId, event, payload });
  },
  emitToTenant() {},
  revokeSession() {},
} as unknown;

const fakePrisma = {
  forTenant: (id: string) => createTenantClient(base, id),
} as unknown;

let svc: NotificationService;

async function temizle(): Promise<void> {
  const tenants = await admin.tenant.findMany({
    where: { slug: { in: [SLUG_A, SLUG_B] } },
    select: { id: true },
  });
  const ids = tenants.map((t) => t.id);
  if (!ids.length) return;
  // FK ON DELETE RESTRICT → çocuktan ebeveyne sırayla sil.
  await admin.notificationReceipt.deleteMany({ where: { tenantId: { in: ids } } });
  await admin.notification.deleteMany({ where: { tenantId: { in: ids } } });
  await admin.pushSubscription.deleteMany({ where: { tenantId: { in: ids } } });
  await admin.grant.deleteMany({ where: { tenantId: { in: ids } } });
  await admin.entitlement.deleteMany({ where: { tenantId: { in: ids } } });
  await admin.user.deleteMany({ where: { tenantId: { in: ids } } });
  await admin.tenant.deleteMany({ where: { id: { in: ids } } });
}

beforeAll(async () => {
  base = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  admin = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_URL_ADMIN } },
  });
  await base.$connect();
  await admin.$connect();

  await temizle();

  const a = await admin.tenant.create({
    data: { ad: "Bildirim Firma A", slug: SLUG_A, kullaniciLimiti: 5 },
  });
  const b = await admin.tenant.create({
    data: { ad: "Bildirim Firma B", slug: SLUG_B, kullaniciLimiti: 5 },
  });
  tenantA = a.id;
  tenantB = b.id;

  const [u1, u2, u3, u4] = await Promise.all([
    admin.user.create({
      data: { tenantId: tenantA, eposta: "na-admin@notif.local", ad: "A-Admin", rol: "tenant_admin" },
    }),
    admin.user.create({
      data: { tenantId: tenantA, eposta: "na-grant@notif.local", ad: "A-Grant", rol: "tenant_user" },
    }),
    admin.user.create({
      data: { tenantId: tenantA, eposta: "na-nogrant@notif.local", ad: "A-NoGrant", rol: "tenant_user" },
    }),
    admin.user.create({
      data: { tenantId: tenantB, eposta: "nb-admin@notif.local", ad: "B-Admin", rol: "tenant_admin" },
    }),
  ]);
  aAdmin = u1.id;
  aUserGrant = u2.id;
  aUserNoGrant = u3.id;
  bAdmin = u4.id;

  // A firması capability'yi entitlement olarak taşır; yalnız aUserGrant'a grant verilir.
  await admin.entitlement.create({
    data: { tenantId: tenantA, capabilityKey: CAP_PATTERN },
  });
  await admin.grant.create({
    data: { tenantId: tenantA, userId: aUserGrant, capabilityKey: CAP_PATTERN },
  });

  svc = new NotificationService(fakePrisma as never, fakeRealtime as never);
});

afterAll(async () => {
  await temizle();
  await base.$disconnect();
  await admin.$disconnect();
});

beforeEach(() => {
  emitKayitlari.length = 0;
});

describe("Bildirim Faz A — izolasyon", () => {
  it("A: tenant izolasyonu — A'nın bildirimi/receipt'i B'ye görünmez", async () => {
    await svc.notify({
      tenantId: tenantA,
      tur: "core.test.tenant",
      baslik: "A firması bildirimi",
      onem: "info",
      hedef: { userIds: [aAdmin, aUserGrant] },
      kaynakModul: "core",
      kanallar: ["inapp"],
    });

    const clientA = createTenantClient(base, tenantA);
    const clientB = createTenantClient(base, tenantB);

    const aNotif = await clientA.notification.findMany({ where: { tur: "core.test.tenant" } });
    const aReceipts = await clientA.notificationReceipt.findMany({
      where: { notification: { tur: "core.test.tenant" } },
    });
    expect(aNotif).toHaveLength(1);
    expect(aReceipts).toHaveLength(2);
    for (const r of aReceipts) expect(r.tenantId).toBe(tenantA);

    // B, A'nın satırlarını hiç görmez (RLS).
    const bNotif = await clientB.notification.findMany({ where: { tur: "core.test.tenant" } });
    const bReceipts = await clientB.notificationReceipt.findMany();
    expect(bNotif).toHaveLength(0);
    for (const r of bReceipts) expect(r.tenantId).not.toBe(tenantA);
  });

  it("B: RLS fail-closed — tenant set edilmeden 0 satır", async () => {
    const notif = await base.notification.findMany();
    const receipts = await base.notificationReceipt.findMany();
    expect(notif).toHaveLength(0);
    expect(receipts).toHaveLength(0);
  });

  it("C: kişi izolasyonu — kullanıcı yalnız kendi receipt'ini görür; başkasınınkini markRead → 404", async () => {
    await svc.notify({
      tenantId: tenantA,
      tur: "core.test.kisi",
      baslik: "Yalnız aUserGrant'a",
      onem: "info",
      hedef: { userIds: [aUserGrant] },
      kaynakModul: "core",
      kanallar: ["inapp"],
    });

    const grantList = await svc.list(aUserGrant, tenantA);
    const noGrantList = await svc.list(aUserNoGrant, tenantA);

    const grantHas = grantList.data.some((b) => b.tur === "core.test.kisi");
    const noGrantHas = noGrantList.data.some((b) => b.tur === "core.test.kisi");
    expect(grantHas).toBe(true);
    expect(noGrantHas).toBe(false);

    // aUserGrant'ın bildirimini bul, aUserNoGrant markRead deneyince 404.
    const hedefBildirim = grantList.data.find((b) => b.tur === "core.test.kisi")!;
    await expect(
      svc.markRead(aUserNoGrant, tenantA, hedefBildirim.id),
    ).rejects.toThrow();

    // Sahibi işaretleyebilir; sonra okunmamış sayısı düşer.
    const oncekiUnread = await svc.unreadCount(aUserGrant, tenantA);
    await svc.markRead(aUserGrant, tenantA, hedefBildirim.id);
    const sonrakiUnread = await svc.unreadCount(aUserGrant, tenantA);
    expect(sonrakiUnread).toBe(oncekiUnread - 1);
  });

  it("D: capability fan-out — admin (grant-muaf) + grant'lı user alır; grant'sız ve diğer tenant almaz", async () => {
    await svc.notify({
      tenantId: tenantA,
      tur: "core.test.cap",
      baslik: "Capability hedefli",
      onem: "uyari",
      hedef: { capability: CAP },
      kaynakModul: "core",
      kanallar: ["inapp"],
    });

    const clientA = createTenantClient(base, tenantA);
    const receipts = await clientA.notificationReceipt.findMany({
      where: { notification: { tur: "core.test.cap" } },
    });
    const alanlar = new Set(receipts.map((r) => r.userId));

    expect(alanlar.has(aAdmin)).toBe(true); // tenant_admin grant'tan muaf
    expect(alanlar.has(aUserGrant)).toBe(true); // grant var
    expect(alanlar.has(aUserNoGrant)).toBe(false); // grant yok
    expect(alanlar.has(bAdmin)).toBe(false); // farklı tenant
    expect(alanlar.size).toBe(2);
  });

  it("E: realtime — emitToUser her hedef için 'notification.yeni' ile çağrılır", async () => {
    await svc.notify({
      tenantId: tenantA,
      tur: "core.test.realtime",
      baslik: "Realtime testi",
      onem: "info",
      hedef: { userIds: [aAdmin, aUserGrant] },
      kaynakModul: "core",
      kanallar: ["inapp"],
    });

    const yeniOlaylar = emitKayitlari.filter((e) => e.event === "notification.yeni");
    const hedefler = new Set(yeniOlaylar.map((e) => e.userId));
    expect(hedefler.has(aAdmin)).toBe(true);
    expect(hedefler.has(aUserGrant)).toBe(true);
    expect(yeniOlaylar).toHaveLength(2);
  });
});
