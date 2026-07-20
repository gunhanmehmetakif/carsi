/**
 * Randevu R1 — Ayarlar & Hub servis testleri (PRD "Faz Planı R1").
 *
 * GERÇEK Postgres + gerçek CryptoService ile çalışır (notification.e2e-spec.ts /
 * ability.e2e-spec.ts felsefesi — Nest DI'sız, doğrudan örnekleme):
 *   - base  (DATABASE_URL)        → RLS'e tabi app rolü
 *   - admin (DATABASE_URL_ADMIN)  → BYPASSRLS rolü (seed/temizlik + fixture kurulumu)
 *   - RandevuService gerçek PrismaService/CryptoService/AuditService ile; yalnız
 *     RealtimeService sahte (R1 henüz event yaymıyor).
 *
 * Kapsam: ayar PATCH, çalışma saati çakışma reddi + PUT + daraltma uyarısı,
 * tatil CRUD + tekilleştirme, sebep/çalışan/etiket CRUD + soft-delete, dil
 * "en az 1 zorunlu" + varsayılan swap, ve takvim/gün müsaitlik hesabı (gerçek
 * şifreli bir randevu satırı üzerinden, dolu/boş slot ayrımı + PII çözme).
 */
import { PrismaClient } from "@prisma/client";
import { createTenantClient } from "../src/core/prisma/tenant-extension";
import { PrismaService } from "../src/core/prisma/prisma.service";
import { CryptoService } from "../src/core/crypto/crypto.service";
import { RlsBypassService } from "../src/core/tenant/rls-bypass.service";
import { EnvKekProvider } from "../src/core/crypto/kek-provider";
import { AuditService } from "../src/common/audit.service";
import { RealtimeService } from "../src/core/realtime/realtime.service";
import { runWithTenant } from "../src/core/prisma/tenant-context";
import { RandevuService } from "../src/modules/randevu/randevu.service";
import { haftaGunu, tarihStringToDate } from "../src/modules/randevu/lib/istanbul-time";
import type { CurrentUser } from "../src/common/decorators/current-user.decorator";

const SLUG = "__randevu_r1__";
const GELECEK_TARIH = "2027-01-04"; // "bugün"den (2026 ortası) güvenle uzak, geçmiş-saat filtresine takılmaz

let base: PrismaClient;
let admin: PrismaClient;
let prismaService: PrismaService;
let svc: RandevuService;
let tenantId: string;
let adminUserId: string;
let user: CurrentUser;

async function temizle(): Promise<void> {
  const t = await admin.tenant.findFirst({ where: { slug: SLUG }, select: { id: true } });
  if (t) {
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
}

beforeAll(async () => {
  base = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  admin = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_ADMIN } } });
  await base.$connect();
  await admin.$connect();
  await temizle();

  const tenant = await admin.tenant.create({ data: { ad: "Randevu R1 Firma", slug: SLUG, kullaniciLimiti: 5 } });
  tenantId = tenant.id;
  const adminUser = await admin.user.create({
    data: { tenantId, eposta: "admin@randevu-r1.local", ad: "R1 Admin", rol: "tenant_admin" },
  });
  adminUserId = adminUser.id;
  user = { userId: adminUserId, tenantId, role: "tenant_admin" };

  prismaService = new PrismaService();
  await prismaService.onModuleInit();
  const rlsBypass = new RlsBypassService(prismaService);
  const kekProvider = new EnvKekProvider();
  const crypto = new CryptoService(prismaService, rlsBypass, kekProvider);
  const audit = new AuditService(prismaService);
  const fakeRealtime = { emitToTenant() {}, emitToUser() {}, emitToPlatform() {}, revokeSession() {} } as unknown as RealtimeService;

  svc = new RandevuService(prismaService, crypto, audit, fakeRealtime);
});

afterAll(async () => {
  await temizle();
  await base.$disconnect();
  await admin.$disconnect();
  await prismaService.onModuleDestroy();
});

/** Servis çağrılarını `forCurrentTenant()`'ın çalışabilmesi için tenant bağlamında sarar. */
function tenantIcinde<T>(fn: () => Promise<T>): Promise<T> {
  return runWithTenant(tenantId, fn);
}

describe("Randevu R1 — Ayarlar & Hub", () => {
  it("ayarGetir: satır yokken varsayılanları döner", async () => {
    const ayar = await tenantIcinde(() => svc.ayarGetir(user));
    expect(ayar.randevuSuresiDk).toBe(30);
    expect(ayar.onayModu).toBe("otomatik");
  });

  it("ayarGuncelle: PATCH ile onayModu + süre güncellenir + audit yazılır", async () => {
    await tenantIcinde(() => svc.ayarGuncelle({ onayModu: "manuel", randevuSuresiDk: 30 }, user, null));
    const ayar = await tenantIcinde(() => svc.ayarGetir(user));
    expect(ayar.onayModu).toBe("manuel");

    const log = await admin.auditLog.findFirst({
      where: { tenantId, action: "randevu.ayarlar.duzenle", resourceType: "randevu_ayar" },
    });
    expect(log).not.toBeNull();
  });

  it("calismaSaatleriGuncelle: aynı gün içinde çakışan aralık reddedilir (422)", async () => {
    await expect(
      tenantIcinde(() =>
        svc.calismaSaatleriGuncelle(
          { aralikar: [
            { gun: 1, baslangic: "09:00", bitis: "13:00" },
            { gun: 1, baslangic: "12:00", bitis: "18:00" }, // 12:00-13:00 çakışıyor
          ] },
          user,
          null,
        ),
      ),
    ).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("calismaSaatleriGuncelle: geçerli çoklu aralık (öğle arası) kaydedilir ve GET ile aynı döner", async () => {
    const gun = haftaGunu(tarihStringToDate(GELECEK_TARIH));
    const sonuc = await tenantIcinde(() =>
      svc.calismaSaatleriGuncelle(
        { aralikar: [
          { gun, baslangic: "09:00", bitis: "12:00" },
          { gun, baslangic: "13:00", bitis: "18:00" },
        ] },
        user,
        null,
      ),
    );
    expect(sonuc.aralikar).toHaveLength(2);

    const liste = await tenantIcinde(() => svc.calismaSaatleriGetir(user));
    expect(liste).toHaveLength(2);
    expect(liste.map((l) => l.baslangic).sort()).toEqual(["09:00", "13:00"]);
  });

  it("tatilOlustur: aynı tarihe ikinci kayıt 409 döner; DELETE sonrası GET listede yok", async () => {
    const tatil = await tenantIcinde(() => svc.tatilOlustur({ tarih: "2027-01-01", aciklama: "Yılbaşı" }, user, null));

    await expect(
      tenantIcinde(() => svc.tatilOlustur({ tarih: "2027-01-01" }, user, null)),
    ).rejects.toMatchObject({ code: "CONFLICT" });

    await tenantIcinde(() => svc.tatilSil(tatil.id, user, null));
    const liste = await tenantIcinde(() => svc.tatillerGetir(user));
    expect(liste.find((t) => t.id === tatil.id)).toBeUndefined();
  });

  it("sebep CRUD + soft delete: silinen sebep listede görünmez", async () => {
    const sebep = await tenantIcinde(() => svc.sebepOlustur({ ad: "Muayene", sira: 0, aktif: true, ozelNitelikli: true }, user, null));
    await tenantIcinde(() => svc.sebepGuncelle(sebep.id, { ad: "Kontrol Muayenesi" }, user, null));

    let liste = await tenantIcinde(() => svc.sebeplerGetir(user));
    expect(liste.find((s) => s.id === sebep.id)?.ad).toBe("Kontrol Muayenesi");

    await tenantIcinde(() => svc.sebepSil(sebep.id, user, null));
    liste = await tenantIcinde(() => svc.sebeplerGetir(user));
    expect(liste.find((s) => s.id === sebep.id)).toBeUndefined();
  });

  it("çalışan + etiket CRUD çalışır", async () => {
    const calisan = await tenantIcinde(() => svc.calisanOlustur({ ad: "Ahmet Bey", sira: 0, aktif: true }, user, null));
    await tenantIcinde(() => svc.calisanGuncelle(calisan.id, { aktif: false }, user, null));
    let calisanlar = await tenantIcinde(() => svc.calisanlarGetir(user));
    expect(calisanlar.find((c) => c.id === calisan.id)?.aktif).toBe(false);
    await tenantIcinde(() => svc.calisanSil(calisan.id, user, null));
    calisanlar = await tenantIcinde(() => svc.calisanlarGetir(user));
    expect(calisanlar.find((c) => c.id === calisan.id)).toBeUndefined();

    const etiket = await tenantIcinde(() => svc.etiketOlustur({ ad: "VIP", renk: "#532468", sira: 0, aktif: true }, user, null));
    let etiketler = await tenantIcinde(() => svc.etiketlerGetir(user));
    expect(etiketler.find((e) => e.id === etiket.id)?.ad).toBe("VIP");
    await tenantIcinde(() => svc.etiketSil(etiket.id, user, null));
    etiketler = await tenantIcinde(() => svc.etiketlerGetir(user));
    expect(etiketler.find((e) => e.id === etiket.id)).toBeUndefined();
  });

  it("dil: en az 1 dil zorunlu + tek varsayılan otomatik kayar", async () => {
    const en = await tenantIcinde(() => svc.dilOlustur({ dilKodu: "en", ad: "English", aktif: true, varsayilan: true }, user, null));
    expect(en.varsayilan).toBe(true);

    const tr = await tenantIcinde(() => svc.dilOlustur({ dilKodu: "tr", ad: "Türkçe", aktif: true, varsayilan: false }, user, null));
    expect(tr.varsayilan).toBe(false);

    // "en"i sil → yalnız "tr" kalır ve otomatik varsayılan olur.
    await tenantIcinde(() => svc.dilSil(en.id, user, null));
    const dillerSonra = await tenantIcinde(() => svc.dillerGetir(user));
    expect(dillerSonra).toHaveLength(1);
    expect(dillerSonra[0]!.dilKodu).toBe("tr");
    expect(dillerSonra[0]!.varsayilan).toBe(true);

    // Son dili silmeye çalış → 422.
    await expect(tenantIcinde(() => svc.dilSil(dillerSonra[0]!.id, user, null))).rejects.toMatchObject({
      code: "VALIDATION",
    });
  });

  it("gun + takvim: gerçek şifreli randevu satırı üzerinden slot dolu/boş ayrımı ve PII çözme", async () => {
    // Bypass ile doğrudan (CryptoService.sifrele ile) bir randevu satırı kur.
    const rlsBypass = new RlsBypassService(prismaService);
    const kekProvider = new EnvKekProvider();
    const crypto = new CryptoService(prismaService, rlsBypass, kekProvider);
    const randevuId = crypto.yeniSatirId();
    const tarih = tarihStringToDate(GELECEK_TARIH);

    await admin.randevu.create({
      data: {
        id: randevuId,
        tenantId,
        kisiAdSifreli: await crypto.sifrele(tenantId, { tablo: "randevu", kolon: "kisi_ad_sifreli", satirId: randevuId }, "Ayşe"),
        kisiSoyadSifreli: await crypto.sifrele(tenantId, { tablo: "randevu", kolon: "kisi_soyad_sifreli", satirId: randevuId }, "Demir"),
        kisiTelefonSifreli: await crypto.sifrele(tenantId, { tablo: "randevu", kolon: "kisi_telefon_sifreli", satirId: randevuId }, "+905321234567"),
        kisiTelefonHmac: await crypto.hmacHesapla(tenantId, "randevu.kisi_telefon", "+905321234567"),
        randevuTarih: tarih,
        randevuSaat: new Date(Date.UTC(1970, 0, 1, 10, 0)),
        randevuBitisSaat: new Date(Date.UTC(1970, 0, 1, 10, 30)),
        sebepAd: "Kontrol",
        durum: "aktif",
        kaynak: "panel",
        createdBy: adminUserId,
      },
    });

    const gunSonuc = await tenantIcinde(() => svc.gun(user, GELECEK_TARIH));
    expect(gunSonuc.aralikar).toHaveLength(2); // 09-12 + 13-18
    expect(gunSonuc.slotlar.length).toBeGreaterThan(0);

    const doluSlot = gunSonuc.slotlar.find((s) => s.saat === "10:00");
    expect(doluSlot?.dolu).toBe(true);
    expect((doluSlot?.randevu as { kisiAd: string } | null)?.kisiAd).toBe("Ayşe");

    const bosSlot = gunSonuc.slotlar.find((s) => s.saat === "09:00");
    expect(bosSlot?.dolu).toBe(false);
    expect(bosSlot?.randevu).toBeNull();

    // Takvim: o gün randevuSayisi=1, tam dolu değil (yalnız 1/11 slot dolu).
    const takvimSonuc = await tenantIcinde(() => svc.takvim(user, GELECEK_TARIH.slice(0, 7)));
    expect(takvimSonuc.gunler[GELECEK_TARIH]?.randevuSayisi).toBe(1);
    expect(takvimSonuc.gunler[GELECEK_TARIH]?.dolu).toBe(false);

    // Tatil günü: aralıklar + slotlar boş döner.
    await tenantIcinde(() => svc.tatilOlustur({ tarih: GELECEK_TARIH, aciklama: "Test tatili" }, user, null));
    const tatilGunSonuc = await tenantIcinde(() => svc.gun(user, GELECEK_TARIH));
    expect(tatilGunSonuc.aralikar).toHaveLength(0);
    expect(tatilGunSonuc.slotlar).toHaveLength(0);

    // Daraltma uyarısı: yeni saatler bu randevuyu (10:00-10:30) dışarıda bırakırsa etkilenen listesine düşer.
    // Önce tatili kaldır (gün tekrar açık olsun).
    const tatilKaydi = (await tenantIcinde(() => svc.tatillerGetir(user))).find((t) => t.tarih === GELECEK_TARIH);
    if (tatilKaydi) await tenantIcinde(() => svc.tatilSil(tatilKaydi.id, user, null));

    const gun2 = haftaGunu(tarih);
    const daraltmaSonuc = await tenantIcinde(() =>
      svc.calismaSaatleriGuncelle({ aralikar: [{ gun: gun2, baslangic: "09:00", bitis: "10:00" }] }, user, null),
    );
    expect(daraltmaSonuc.etkilenenRandevular.some((r) => r.id === randevuId)).toBe(true);
  });
});
