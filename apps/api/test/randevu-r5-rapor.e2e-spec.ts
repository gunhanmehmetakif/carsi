/**
 * Randevu R5 — "Rapor" aggregate servis testleri (PRD "Faz Planı R5" + "Rapor —
 * /randevu/rapor", dosyalar/prd-randevu.md v1.9). randevu-r2.e2e-spec.ts ile aynı
 * felsefe: GERÇEK Postgres + gerçek CryptoService, Nest DI'sız doğrudan örnekleme.
 *
 * Kapsam: raporOzet KPI'ları (toplam/tamamlanan/gelmedi/iptal/no-show %),
 * raporDetay veri setleri (zaman serisi günlük/aylık, sebep/kaynak dağılımı,
 * çalışan performansı — yalnız cokluCalisanAcik), varsayılan dönem (son 30 gün)
 * kapsamı, tenant izolasyonu (RLS). Yetki (randevu.rapor.goruntule) guard
 * seviyesinde uygulanır (RequireCapGuard, ability.e2e-spec kapsamı) — burada
 * servis davranışı test edilir.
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

const SLUG = "__randevu_r5__";
const SLUG_B = "__randevu_r5_b__";
const TARIH_1 = "2027-03-01";
const TARIH_2 = "2027-03-02";
const TELEFON = "05327825723";

let admin: PrismaClient;
let prismaService: PrismaService;
let svc: RandevuService;
let tenantId: string;
let tenantIdB: string;
let user: CurrentUser;
let userB: CurrentUser;
let aydinlatmaMetinId: string;
let sebepAId: string;
let sebepBId: string;

async function temizleTenant(slug: string): Promise<void> {
  const t = await admin.tenant.findFirst({ where: { slug }, select: { id: true } });
  if (!t) return;
  await admin.randevuEtiketIliskisi.deleteMany({ where: { tenantId: t.id } });
  await admin.randevu.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuKvkkMetin.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuDil.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuEtiket.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuCalisan.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuSebepCeviri.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuSebep.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuTatil.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuCalismaSaati.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuAyar.deleteMany({ where: { tenantId: t.id } });
  await admin.auditLog.deleteMany({ where: { tenantId: t.id } });
  await admin.user.deleteMany({ where: { tenantId: t.id } });
  await admin.tenant.delete({ where: { id: t.id } });
}

function icinde<T>(tId: string, fn: () => Promise<T>): Promise<T> {
  return runWithTenant(tId, fn);
}

/** Verilen tarih/saatte aktif randevu oluşturur; id döner. */
async function randevuKur(tId: string, u: CurrentUser, tarih: string, saat: string, sebepId: string, calisanId: string | null = null): Promise<string> {
  const r = await icinde(tId, () =>
    svc.randevuOlustur(
      {
        ad: "Ayşe", soyad: "Demir", telefon: TELEFON, sebepId, digerSebep: null,
        tarih, saat, calisanId, not: null, etiketIdler: [], cakismayaIzin: false,
        aydinlatmaOnay: true, aydinlatmaMetinId, acikRizaOnay: undefined, acikRizaMetinId: null,
      },
      u, null,
    ),
  );
  return r.id;
}

beforeAll(async () => {
  admin = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_ADMIN } } });
  await admin.$connect();
  await temizleTenant(SLUG);
  await temizleTenant(SLUG_B);

  const tenant = await admin.tenant.create({ data: { ad: "Randevu R5 Firma", slug: SLUG, kullaniciLimiti: 5 } });
  tenantId = tenant.id;
  const adminUser = await admin.user.create({ data: { tenantId, eposta: "admin@randevu-r5.local", ad: "R5 Admin", rol: "tenant_admin" } });
  user = { userId: adminUser.id, tenantId, role: "tenant_admin" };

  const tenantB = await admin.tenant.create({ data: { ad: "Randevu R5 Firma B", slug: SLUG_B, kullaniciLimiti: 5 } });
  tenantIdB = tenantB.id;
  const adminUserB = await admin.user.create({ data: { tenantId: tenantIdB, eposta: "admin@randevu-r5-b.local", ad: "R5 Admin B", rol: "tenant_admin" } });
  userB = { userId: adminUserB.id, tenantId: tenantIdB, role: "tenant_admin" };

  prismaService = new PrismaService();
  await prismaService.onModuleInit();
  const rlsBypass = new RlsBypassService(prismaService);
  const crypto = new CryptoService(prismaService, rlsBypass, new EnvKekProvider());
  const auditSvc = new AuditService(prismaService);
  const fakeRealtime = { emitToTenant() {}, emitToUser() {}, emitToPlatform() {}, revokeSession() {} } as unknown as RealtimeService;
  svc = new RandevuService(prismaService, crypto, auditSvc, fakeRealtime);

  // Her iki tenant için 7 gün 09:00-18:00 (tarih seçimini haftanın gününe bağlamamak için).
  const tumGunler = Array.from({ length: 7 }, (_, gun) => ({ gun, baslangic: "09:00", bitis: "18:00" }));
  await icinde(tenantId, () => svc.calismaSaatleriGuncelle({ aralikar: tumGunler }, user, null));
  await icinde(tenantIdB, () => svc.calismaSaatleriGuncelle({ aralikar: tumGunler }, userB, null));

  // KVKK aydınlatma + sebepler (A firma).
  const aydinlatma = await icinde(tenantId, () => svc.kvkkYayinla({ tur: "aydinlatma", icerik: "Aydınlatma v1", dilKodu: "tr" }, user, null));
  aydinlatmaMetinId = aydinlatma.id;
  const sebepA = await icinde(tenantId, () => svc.sebepOlustur({ ad: "Kontrol", sira: 0, aktif: true, ozelNitelikli: false }, user, null));
  sebepAId = sebepA.id;
  const sebepB = await icinde(tenantId, () => svc.sebepOlustur({ ad: "Muayene", sira: 1, aktif: true, ozelNitelikli: false }, user, null));
  sebepBId = sebepB.id;

  // TARIH_1'de 4 randevu: aktif / tamamlandı / gelmedi / iptal.
  await randevuKur(tenantId, user, TARIH_1, "09:00", sebepAId); // aktif kalır
  const bId = await randevuKur(tenantId, user, TARIH_1, "10:00", sebepAId);
  const cId = await randevuKur(tenantId, user, TARIH_1, "11:00", sebepBId);
  const dId = await randevuKur(tenantId, user, TARIH_1, "12:00", sebepBId);
  await icinde(tenantId, () => svc.randevuTamamla(bId, { tamamlamaNotu: null, takipRandevusu: null }, user, null));
  await icinde(tenantId, () => svc.randevuGelmedi(cId, { not: null }, user, null));
  await icinde(tenantId, () => svc.randevuIptal(dId, user, null));

  // B firmasında TARIH_1'de 1 randevu (tenant izolasyonu kanıtı).
  const aydinlatmaB = await icinde(tenantIdB, () => svc.kvkkYayinla({ tur: "aydinlatma", icerik: "Aydınlatma v1", dilKodu: "tr" }, userB, null));
  const sebepBfirma = await icinde(tenantIdB, () => svc.sebepOlustur({ ad: "Kontrol", sira: 0, aktif: true, ozelNitelikli: false }, userB, null));
  await icinde(tenantIdB, () =>
    svc.randevuOlustur(
      {
        ad: "B", soyad: "Kişi", telefon: TELEFON, sebepId: sebepBfirma.id, digerSebep: null,
        tarih: TARIH_1, saat: "09:00", calisanId: null, not: null, etiketIdler: [], cakismayaIzin: false,
        aydinlatmaOnay: true, aydinlatmaMetinId: aydinlatmaB.id, acikRizaOnay: undefined, acikRizaMetinId: null,
      },
      userB, null,
    ),
  );
});

afterAll(async () => {
  await temizleTenant(SLUG);
  await temizleTenant(SLUG_B);
  await admin.$disconnect();
  await prismaService.onModuleDestroy();
});

describe("Randevu R5 — rapor/ozet", () => {
  it("dönem KPI'ları: toplam/tamamlanan/gelmedi/iptal + no-show oranı", async () => {
    const { kpi, aralik } = await icinde(tenantId, () => svc.raporOzet(user, { baslangic: TARIH_1, bitis: TARIH_1 }));
    expect(aralik).toEqual({ baslangic: TARIH_1, bitis: TARIH_1 });
    expect(kpi.toplam).toBe(4);
    expect(kpi.tamamlanan).toBe(1);
    expect(kpi.gelmedi).toBe(1);
    expect(kpi.iptal).toBe(1);
    // gelmedi / (tamamlandi + gelmedi) = 1/2 = %50.0
    expect(kpi.noShowOrani).toBe(50);
  });

  it("no-show oranı kapanan randevu yoksa 0 (sıfıra bölme yok)", async () => {
    // Gelecekteki boş bir gün: kapanan (tamamlandı/gelmedi) yok.
    const { kpi } = await icinde(tenantId, () => svc.raporOzet(user, { baslangic: "2027-03-15", bitis: "2027-03-15" }));
    expect(kpi.toplam).toBe(0);
    expect(kpi.noShowOrani).toBe(0);
  });

  it("varsayılan dönem son 30 gün — uzak gelecekteki randevuları kapsamaz", async () => {
    const { kpi } = await icinde(tenantId, () => svc.raporOzet(user, {}));
    expect(kpi.toplam).toBe(0);
  });

  it("tenant izolasyonu: A firması yalnız kendi randevularını sayar (RLS)", async () => {
    const a = await icinde(tenantId, () => svc.raporOzet(user, { baslangic: TARIH_1, bitis: TARIH_1 }));
    const b = await icinde(tenantIdB, () => svc.raporOzet(userB, { baslangic: TARIH_1, bitis: TARIH_1 }));
    expect(a.kpi.toplam).toBe(4);
    expect(b.kpi.toplam).toBe(1);
  });
});

describe("Randevu R5 — rapor/detay", () => {
  it("zaman serisi (günlük) + kaynak + sebep dağılımı", async () => {
    const d = await icinde(tenantId, () => svc.raporDetay(user, { baslangic: TARIH_1, bitis: TARIH_1, gruplama: "gunluk" }));
    expect(d.zamanSerisi).toEqual([{ etiket: TARIH_1, sayi: 4 }]);
    // Tüm randevular panel kaynaklı.
    expect(d.kaynakDagilimi).toEqual([{ etiket: "panel", sayi: 4 }]);
    // Sebep dağılımı 4'e toplanır (Kontrol 2 + Muayene 2), azalan sırada.
    expect(d.sebepDagilimi.reduce((t, s) => t + s.sayi, 0)).toBe(4);
    expect(d.sebepDagilimi[0]!.sayi).toBeGreaterThanOrEqual(d.sebepDagilimi[d.sebepDagilimi.length - 1]!.sayi);
  });

  it("aylık gruplama: gün kovaları YYYY-MM'e toplanır", async () => {
    const d = await icinde(tenantId, () => svc.raporDetay(user, { baslangic: TARIH_1, bitis: TARIH_2, gruplama: "aylik" }));
    expect(d.gruplama).toBe("aylik");
    expect(d.zamanSerisi).toEqual([{ etiket: "2027-03", sayi: 4 }]);
  });

  it("çalışan performansı: cokluCalisanAcik kapalıyken boş", async () => {
    const d = await icinde(tenantId, () => svc.raporDetay(user, { baslangic: TARIH_1, bitis: TARIH_1, gruplama: "gunluk" }));
    expect(d.calisanPerformansi).toEqual([]);
  });

  it("çalışan performansı: cokluCalisanAcik açıkken çalışan kırılımı döner", async () => {
    await icinde(tenantId, () => svc.ayarGuncelle({ cokluCalisanAcik: true }, user, null));
    const calisan = await icinde(tenantId, () => svc.calisanOlustur({ ad: "Dr. Zeynep", sira: 0, aktif: true }, user, null));
    await randevuKur(tenantId, user, TARIH_2, "09:00", sebepAId, calisan.id);

    const d = await icinde(tenantId, () => svc.raporDetay(user, { baslangic: TARIH_2, bitis: TARIH_2, gruplama: "gunluk" }));
    expect(d.calisanPerformansi).toEqual([{ etiket: "Dr. Zeynep", sayi: 1 }]);
  });
});
