/**
 * QrMenuService — Garson Çağrı Sesi (iki katman, Model B) e2e testleri
 * (MODULE-STANDARD §2.9; qr-menu.service.ts getirGarsonSesAyarlari/
 * guncelleGarsonSesTercihi).
 *
 * GERÇEK Postgres ile çalışır — ability.e2e-spec.ts / notification.e2e-spec.ts
 * deseniyle aynı:
 *   - admin (DATABASE_URL_ADMIN) → fixture kurulum/temizlik (bypass RLS).
 *   - base + createTenantClient(base, tenantId) → forCurrentTenant()'ın
 *     GERÇEKTEN kullandığı RLS'e tabi yol; `runWithTenant` ile AsyncLocalStorage
 *     bağlamı kurulur (Nest DI'sız doğrudan servis çağrısı).
 *
 * Kapsam:
 *   A) Model B ana anahtar — firma izni KAPALIYSA kullanıcı tercihi ne olursa
 *      olsun etkin değer kapalı kalır (kilit). Firma izin verince aynı
 *      kullanıcı tercihi devreye girer.
 *   B) Hesap bazlı bağımsızlık — aynı tenant içindeki iki kullanıcının
 *      tercihi birbirinden bağımsızdır (cihaz değil, hesap bazlı).
 *   C) RLS fail-closed — tenant bağlamı olmadan qr_garson_ses_tercihi 0 satır.
 */
import { PrismaClient } from "@prisma/client";
import { createTenantClient } from "../src/core/prisma/tenant-extension";
import { runWithTenant } from "../src/core/prisma/tenant-context";
import { QrMenuService } from "../src/modules/qr-menu/qr-menu.service";
import type { CurrentUser } from "../src/common/decorators/current-user.decorator";

const SLUG = "__qr_garson_ses_test__";

let base: PrismaClient;
let admin: PrismaClient;
let tenantId: string;
let userA: string; // sesliAnons=true isteyen kullanıcı
let userB: string; // hiç dokunmayan kullanıcı (bağımsızlık testi)

const fakeAudit = { log: async () => {} };
const fakeRealtime = { emitToTenant() {}, emitToUser() {}, revokeSession() {} };
const fakeFiles = {};
const fakeNotifications = { notify: async () => {} };
const fakeKota = {
  kotaKontrol: async () => ({ tanim: undefined, limit: null, kullanim: 0, asildi: false }),
  kotaKontrolVeUyar: async () => {},
};

let svc: QrMenuService;

function user(userId: string): CurrentUser {
  return { userId, tenantId, role: "tenant_user" };
}

async function temizle(): Promise<void> {
  const tenant = await admin.tenant.findFirst({ where: { slug: SLUG }, select: { id: true } });
  if (!tenant) return;
  await admin.qrGarsonSesTercihi.deleteMany({ where: { tenantId: tenant.id } });
  await admin.qrMenuAyarlari.deleteMany({ where: { tenantId: tenant.id } });
  await admin.user.deleteMany({ where: { tenantId: tenant.id } });
  await admin.tenant.deleteMany({ where: { id: tenant.id } });
}

beforeAll(async () => {
  base = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  admin = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_ADMIN } } });
  await base.$connect();
  await admin.$connect();

  await temizle();

  const tenant = await admin.tenant.create({
    data: { ad: "Garson Ses Test Firması", slug: SLUG, kullaniciLimiti: 5 },
  });
  tenantId = tenant.id;

  const [a, b] = await Promise.all([
    admin.user.create({
      data: { tenantId, eposta: "gs-a@test.local", ad: "Kullanıcı A", rol: "tenant_user" },
    }),
    admin.user.create({
      data: { tenantId, eposta: "gs-b@test.local", ad: "Kullanıcı B", rol: "tenant_user" },
    }),
  ]);
  userA = a.id;
  userB = b.id;

  const fakePrisma = {
    forCurrentTenant: () => {
      const currentTenantId = tenantId;
      return createTenantClient(base, currentTenantId);
    },
  };

  svc = new QrMenuService(
    fakePrisma as never,
    fakeAudit as never,
    fakeRealtime as never,
    fakeFiles as never,
    fakeNotifications as never,
    fakeKota as never,
    undefined,
  );
});

afterAll(async () => {
  await temizle();
  await base.$disconnect();
  await admin.$disconnect();
});

describe("QrMenuService — Garson Çağrı Sesi (iki katman, Model B)", () => {
  it("A: firma izni kapalıyken kullanıcı isteği yok sayılır (kilit); açılınca devreye girer", async () => {
    // Firma: sesli anons izni KAPALI (varsayılan zaten false — açıkça da yazalım).
    await admin.qrMenuAyarlari.upsert({
      where: { tenantId },
      create: { tenantId, garsonSesliAnonsIzin: false },
      update: { garsonSesliAnonsIzin: false },
    });

    const guncel = await runWithTenant(tenantId, () =>
      svc.guncelleGarsonSesTercihi({ sesliAnons: true }, user(userA), "127.0.0.1"),
    );
    // Kullanıcı tercihi kaydedildi ama firma kilitli → etkin değer KAPALI kalmalı.
    expect(guncel.kullanici.sesliAnons).toBe(true);
    expect(guncel.etkin.anons).toBe(false);

    // Firma izni açılınca AYNI kullanıcı tercihi artık devreye girer.
    await admin.qrMenuAyarlari.update({
      where: { tenantId },
      data: { garsonSesliAnonsIzin: true },
    });
    const guncelAcik = await runWithTenant(tenantId, () => svc.getirGarsonSesAyarlari(user(userA)));
    expect(guncelAcik.etkin.anons).toBe(true);
  });

  it("B: hesap bazlı bağımsızlık — bir kullanıcının tercihi diğerini etkilemez", async () => {
    await admin.qrMenuAyarlari.upsert({
      where: { tenantId },
      create: { tenantId, garsonBildirimSesiIzin: true },
      update: { garsonBildirimSesiIzin: true },
    });

    await runWithTenant(tenantId, () =>
      svc.guncelleGarsonSesTercihi({ bildirimSesi: false }, user(userA), "127.0.0.1"),
    );

    const aAyarlar = await runWithTenant(tenantId, () => svc.getirGarsonSesAyarlari(user(userA)));
    const bAyarlar = await runWithTenant(tenantId, () => svc.getirGarsonSesAyarlari(user(userB)));

    expect(aAyarlar.etkin.can).toBe(false); // A kendi hesabında kapattı
    expect(bAyarlar.etkin.can).toBe(true); // B'ye dokunulmadı → firma varsayılanı (açık)
  });

  it("C: RLS fail-closed — tenant bağlamı olmadan qr_garson_ses_tercihi 0 satır", async () => {
    const satirlar = await base.qrGarsonSesTercihi.findMany({ where: { tenantId } });
    expect(satirlar).toHaveLength(0);
  });
});
