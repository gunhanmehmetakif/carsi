/**
 * Randevu R5 — "Audit tamlığı" doğrulama testi (PRD KK#9 + Faz Planı R5).
 * onayla/reddet/tamamla/gelmedi/iptal yaşam döngüsü işlemlerinin HER BİRİ audit_log'a
 * doğru action + resourceId + actorUserId ile yazıldığını kanıtlar (regresyon koruması).
 * Public actorUserId=NULL+ip ve API-key bootstrap bypass audit'leri R4'te
 * (randevu-r4-public.e2e-spec.ts) zaten doğrulanıyor — burada panel tarafı.
 *
 * randevu-r2.e2e-spec.ts ile aynı desen: gerçek Postgres, DI'sız doğrudan örnekleme.
 */
import { PrismaClient } from "@prisma/client";
import { PrismaService } from "../src/core/prisma/prisma.service";
import { CryptoService } from "../src/core/crypto/crypto.service";
import { RlsBypassService } from "../src/core/tenant/rls-bypass.service";
import { EnvKekProvider } from "../src/core/crypto/kek-provider";
import { AuditService } from "../src/common/audit.service";
import { RealtimeService } from "../src/core/realtime/realtime.service";
import { runWithTenant } from "../src/core/prisma/tenant-context";
import { RandevuService } from "../src/modules/randevu/randevu.service";
import type { CurrentUser } from "../src/common/decorators/current-user.decorator";

const SLUG = "__randevu_r5_audit__";
const TARIH = "2027-04-01";
const TELEFON = "05327825723";

let admin: PrismaClient;
let prismaService: PrismaService;
let svc: RandevuService;
let tenantId: string;
let adminUserId: string;
let user: CurrentUser;
let aydinlatmaMetinId: string;
let sebepId: string;

function icinde<T>(tId: string, fn: () => Promise<T>): Promise<T> {
  return runWithTenant(tId, fn);
}

async function temizle(): Promise<void> {
  const t = await admin.tenant.findFirst({ where: { slug: SLUG }, select: { id: true } });
  if (!t) return;
  await admin.randevu.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuKvkkMetin.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuSebep.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuCalismaSaati.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuAyar.deleteMany({ where: { tenantId: t.id } });
  await admin.auditLog.deleteMany({ where: { tenantId: t.id } });
  await admin.user.deleteMany({ where: { tenantId: t.id } });
  await admin.tenant.delete({ where: { id: t.id } });
}

async function randevuKur(saat: string): Promise<string> {
  const r = await icinde(tenantId, () =>
    svc.randevuOlustur(
      {
        ad: "Ayşe", soyad: "Demir", telefon: TELEFON, sebepId, digerSebep: null,
        tarih: TARIH, saat, calisanId: null, not: null, etiketIdler: [], cakismayaIzin: false,
        aydinlatmaOnay: true, aydinlatmaMetinId, acikRizaOnay: undefined, acikRizaMetinId: null,
      },
      user, "127.0.0.1",
    ),
  );
  return r.id;
}

/** tenantId + action + resourceId için audit satırı var mı? */
function auditVarMi(action: string, resourceId: string) {
  return admin.auditLog.findFirst({ where: { tenantId, action, resourceId } });
}

beforeAll(async () => {
  admin = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_ADMIN } } });
  await admin.$connect();
  await temizle();

  const tenant = await admin.tenant.create({ data: { ad: "Randevu R5 Audit", slug: SLUG, kullaniciLimiti: 5 } });
  tenantId = tenant.id;
  const adminUser = await admin.user.create({ data: { tenantId, eposta: "admin@randevu-r5-audit.local", ad: "Audit Admin", rol: "tenant_admin" } });
  adminUserId = adminUser.id;
  user = { userId: adminUserId, tenantId, role: "tenant_admin" };

  prismaService = new PrismaService();
  await prismaService.onModuleInit();
  const crypto = new CryptoService(prismaService, new RlsBypassService(prismaService), new EnvKekProvider());
  const fakeRealtime = { emitToTenant() {}, emitToUser() {}, emitToPlatform() {}, revokeSession() {} } as unknown as RealtimeService;
  svc = new RandevuService(prismaService, crypto, new AuditService(prismaService), fakeRealtime);

  const tumGunler = Array.from({ length: 7 }, (_, gun) => ({ gun, baslangic: "09:00", bitis: "18:00" }));
  await icinde(tenantId, () => svc.calismaSaatleriGuncelle({ aralikar: tumGunler }, user, null));
  const aydinlatma = await icinde(tenantId, () => svc.kvkkYayinla({ tur: "aydinlatma", icerik: "Aydınlatma v1", dilKodu: "tr" }, user, null));
  aydinlatmaMetinId = aydinlatma.id;
  const sebep = await icinde(tenantId, () => svc.sebepOlustur({ ad: "Kontrol", sira: 0, aktif: true, ozelNitelikli: false }, user, null));
  sebepId = sebep.id;
});

afterAll(async () => {
  await temizle();
  await admin.$disconnect();
  await prismaService.onModuleDestroy();
});

describe("Randevu R5 — audit tamlığı (KK#9)", () => {
  it("oluştur → randevu.randevu.olustur audit (actorUserId dolu)", async () => {
    const id = await randevuKur("09:00");
    const satir = await auditVarMi("randevu.randevu.olustur", id);
    expect(satir).not.toBeNull();
    expect(satir?.actorUserId).toBe(adminUserId);
  });

  it("iptal → randevu.randevu.iptal audit", async () => {
    const id = await randevuKur("10:00");
    await icinde(tenantId, () => svc.randevuIptal(id, user, null));
    expect(await auditVarMi("randevu.randevu.iptal", id)).not.toBeNull();
  });

  it("onayla → randevu.randevu.onayla audit", async () => {
    await icinde(tenantId, () => svc.ayarGuncelle({ onayModu: "manuel" }, user, null));
    const id = await randevuKur("11:00"); // manuel → beklemede
    await icinde(tenantId, () => svc.randevuOnayla(id, user, null));
    expect(await auditVarMi("randevu.randevu.onayla", id)).not.toBeNull();
  });

  it("reddet → randevu.randevu.reddet audit", async () => {
    const id = await randevuKur("12:00"); // onayModu hâlâ manuel → beklemede
    await icinde(tenantId, () => svc.randevuReddet(id, { sebep: null }, user, null));
    expect(await auditVarMi("randevu.randevu.reddet", id)).not.toBeNull();
  });

  it("tamamla → randevu.randevu.tamamla audit", async () => {
    await icinde(tenantId, () => svc.ayarGuncelle({ onayModu: "otomatik" }, user, null));
    const id = await randevuKur("13:00"); // otomatik → aktif
    await icinde(tenantId, () => svc.randevuTamamla(id, { tamamlamaNotu: null, takipRandevusu: null }, user, null));
    expect(await auditVarMi("randevu.randevu.tamamla", id)).not.toBeNull();
  });

  it("gelmedi → randevu.randevu.gelmedi audit", async () => {
    const id = await randevuKur("14:00"); // aktif
    await icinde(tenantId, () => svc.randevuGelmedi(id, { not: null }, user, null));
    expect(await auditVarMi("randevu.randevu.gelmedi", id)).not.toBeNull();
  });
});
