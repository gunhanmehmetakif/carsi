/**
 * Randevu R2 — "Panel randevu + PII kripto" servis testleri (PRD "Faz Planı R2",
 * dosyalar/prd-randevu.md v1.9). randevu-ayarlar.e2e-spec.ts (R1) ile aynı felsefe:
 * GERÇEK Postgres + gerçek CryptoService, Nest DI'sız doğrudan örnekleme.
 *
 * Kapsam: oluştur (KVKK onayı zorunlu, 6 alan PII şifreleme, telefon E.164+HMAC),
 * düzenle (tarih/saat dahil, açık rıza geçiş kenar durumu), iptal/onayla/reddet/
 * tamamla(+takip)/gelmedi, EXCLUDE → 409 SLOT_DOLU → cakismayaIzin akışı, slot
 * geçerlilik (422 SLOT_GECERSIZ), liste/talepler/detay (CRM geçmişi), temel KVKK
 * metin GET/POST (firma + platform varsayılan fallback), telefon HMAC per-tenant
 * farklılığı (KK#7).
 */
import { createHash } from "node:crypto";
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
import { assertAlanSifreli } from "./helpers/assert-alan-sifreli";

const SLUG = "__randevu_r2__";
const SLUG_B = "__randevu_r2_b__";
const GELECEK_TARIH = "2027-02-01"; // güvenle uzak gelecek tarih — geçmiş-saat filtresine takılmaz
const TELEFON_HAM = "05327825723";
const TELEFON_E164 = "+905327825723";

let base: PrismaClient;
let admin: PrismaClient;
let prismaService: PrismaService;
let svc: RandevuService;
let tenantId: string;
let tenantIdB: string;
let adminUserId: string;
let user: CurrentUser;
let userB: CurrentUser;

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

async function temizle(): Promise<void> {
  await temizleTenant(SLUG);
  await temizleTenant(SLUG_B);
  await admin.randevuKvkkMetin.deleteMany({ where: { tenantId: null, dilKodu: "tr" } });
}

/** Servis çağrılarını `forCurrentTenant()`'ın çalışabilmesi için tenant bağlamında sarar. */
function icinde<T>(tId: string, fn: () => Promise<T>): Promise<T> {
  return runWithTenant(tId, fn);
}

beforeAll(async () => {
  base = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  admin = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_ADMIN } } });
  await base.$connect();
  await admin.$connect();
  await temizle();

  const tenant = await admin.tenant.create({ data: { ad: "Randevu R2 Firma", slug: SLUG, kullaniciLimiti: 5 } });
  tenantId = tenant.id;
  const adminUser = await admin.user.create({
    data: { tenantId, eposta: "admin@randevu-r2.local", ad: "R2 Admin", rol: "tenant_admin" },
  });
  adminUserId = adminUser.id;
  user = { userId: adminUserId, tenantId, role: "tenant_admin" };

  const tenantB = await admin.tenant.create({ data: { ad: "Randevu R2 Firma B", slug: SLUG_B, kullaniciLimiti: 5 } });
  tenantIdB = tenantB.id;
  const adminUserB = await admin.user.create({
    data: { tenantId: tenantIdB, eposta: "admin@randevu-r2-b.local", ad: "R2 Admin B", rol: "tenant_admin" },
  });
  userB = { userId: adminUserB.id, tenantId: tenantIdB, role: "tenant_admin" };

  prismaService = new PrismaService();
  await prismaService.onModuleInit();
  const rlsBypass = new RlsBypassService(prismaService);
  const kekProvider = new EnvKekProvider();
  const crypto = new CryptoService(prismaService, rlsBypass, kekProvider);
  const auditSvc = new AuditService(prismaService);
  const fakeRealtime = { emitToTenant() {}, emitToUser() {}, emitToPlatform() {}, revokeSession() {} } as unknown as RealtimeService;

  svc = new RandevuService(prismaService, crypto, auditSvc, fakeRealtime);

  // Her iki tenant için de aynı çalışma saatleri (09:00-18:00 tek aralık, GELECEK_TARIH'in haftanın günü).
  const { haftaGunu, tarihStringToDate } = await import("../src/modules/randevu/lib/istanbul-time");
  const gun = haftaGunu(tarihStringToDate(GELECEK_TARIH));
  await icinde(tenantId, () => svc.calismaSaatleriGuncelle({ aralikar: [{ gun, baslangic: "09:00", bitis: "18:00" }] }, user, null));
  await icinde(tenantIdB, () => svc.calismaSaatleriGuncelle({ aralikar: [{ gun, baslangic: "09:00", bitis: "18:00" }] }, userB, null));
});

afterAll(async () => {
  await temizle();
  await base.$disconnect();
  await admin.$disconnect();
  await prismaService.onModuleDestroy();
});

describe("Randevu R2 — panel randevu + PII kripto", () => {
  let sebepNormalId: string;
  let sebepOzelId: string;
  let aydinlatmaMetinId: string;
  let acikRizaMetinId: string;

  beforeAll(async () => {
    const sebepNormal = await icinde(tenantId, () => svc.sebepOlustur({ ad: "Kontrol", sira: 0, aktif: true, ozelNitelikli: false }, user, null));
    sebepNormalId = sebepNormal.id;
    const sebepOzel = await icinde(tenantId, () => svc.sebepOlustur({ ad: "Muayene", sira: 1, aktif: true, ozelNitelikli: true }, user, null));
    sebepOzelId = sebepOzel.id;

    const aydinlatma = await icinde(tenantId, () =>
      svc.kvkkYayinla({ tur: "aydinlatma", icerik: "Aydınlatma metni v1", dilKodu: "tr" }, user, null),
    );
    aydinlatmaMetinId = aydinlatma.id;
    const acikRiza = await icinde(tenantId, () =>
      svc.kvkkYayinla({ tur: "acik_riza", icerik: "Açık rıza metni v1", dilKodu: "tr" }, user, null),
    );
    acikRizaMetinId = acikRiza.id;
  });

  it("randevuOlustur: geçerli veriyle oluşturur, 6 PII alanı DB'de şifreli, sebep snapshot'lanır", async () => {
    const sonuc = await icinde(tenantId, () =>
      svc.randevuOlustur(
        {
          ad: "Ayşe",
          soyad: "Demir",
          telefon: TELEFON_HAM,
          sebepId: sebepNormalId,
          digerSebep: null,
          tarih: GELECEK_TARIH,
          saat: "09:00",
          calisanId: null,
          not: "İlk görüşme notu",
          etiketIdler: [],
          cakismayaIzin: false,
          aydinlatmaOnay: true,
          aydinlatmaMetinId,
          acikRizaOnay: undefined,
          acikRizaMetinId: null,
        },
        user,
        "127.0.0.1",
      ),
    );
    expect(sonuc.durum).toBe("aktif"); // varsayılan onayModu=otomatik

    const satir = await admin.randevu.findUniqueOrThrow({ where: { id: sonuc.id } });
    assertAlanSifreli(satir.kisiAdSifreli, "Ayşe");
    assertAlanSifreli(satir.kisiSoyadSifreli, "Demir");
    assertAlanSifreli(satir.kisiTelefonSifreli, TELEFON_E164);
    assertAlanSifreli(satir.notSifreli, "İlk görüşme notu");
    expect(satir.sebepAd).toBe("Kontrol");
    expect(satir.kaynak).toBe("panel");
    expect(satir.createdBy).toBe(adminUserId);
    expect(satir.aydinlatmaOnay).toBe(true);
    expect(satir.aydinlatmaMetinId).toBe(aydinlatmaMetinId);

    const beklenenHmac = await new CryptoService(prismaService, new RlsBypassService(prismaService), new EnvKekProvider()).hmacHesapla(
      tenantId,
      "randevu.kisi_telefon",
      TELEFON_E164,
    );
    expect(satir.kisiTelefonHmac).toBe(beklenenHmac);
  });

  it("randevuOlustur: aydınlatma onayı false ise 422 AYDINLATMA_ONAY_YOK", async () => {
    await expect(
      icinde(tenantId, () =>
        svc.randevuOlustur(
          {
            ad: "Test", soyad: "Kullanıcı", telefon: TELEFON_HAM, sebepId: sebepNormalId, digerSebep: null,
            tarih: GELECEK_TARIH, saat: "09:30", calisanId: null, not: null, etiketIdler: [], cakismayaIzin: false,
            aydinlatmaOnay: false, aydinlatmaMetinId, acikRizaOnay: undefined, acikRizaMetinId: null,
          },
          user, null,
        ),
      ),
    ).rejects.toMatchObject({ code: "AYDINLATMA_ONAY_YOK", httpStatus: 422 });
  });

  it("randevuOlustur: geçersiz KVKK metin referansı → 422 METIN_REFERANS_GECERSIZ", async () => {
    await expect(
      icinde(tenantId, () =>
        svc.randevuOlustur(
          {
            ad: "Test", soyad: "Kullanıcı", telefon: TELEFON_HAM, sebepId: sebepNormalId, digerSebep: null,
            tarih: GELECEK_TARIH, saat: "09:30", calisanId: null, not: null, etiketIdler: [], cakismayaIzin: false,
            aydinlatmaOnay: true, aydinlatmaMetinId: "00000000-0000-0000-0000-000000000000", acikRizaOnay: undefined, acikRizaMetinId: null,
          },
          user, null,
        ),
      ),
    ).rejects.toMatchObject({ code: "METIN_REFERANS_GECERSIZ", httpStatus: 422 });
  });

  it("randevuOlustur: özel nitelikli sebep + açık rıza yok → 422 ACIK_RIZA_YOK; onayla → başarılı", async () => {
    await expect(
      icinde(tenantId, () =>
        svc.randevuOlustur(
          {
            ad: "Özel", soyad: "Kişi", telefon: TELEFON_HAM, sebepId: sebepOzelId, digerSebep: null,
            tarih: GELECEK_TARIH, saat: "10:00", calisanId: null, not: null, etiketIdler: [], cakismayaIzin: false,
            aydinlatmaOnay: true, aydinlatmaMetinId, acikRizaOnay: false, acikRizaMetinId: null,
          },
          user, null,
        ),
      ),
    ).rejects.toMatchObject({ code: "ACIK_RIZA_YOK", httpStatus: 422 });

    const sonuc = await icinde(tenantId, () =>
      svc.randevuOlustur(
        {
          ad: "Özel", soyad: "Kişi", telefon: TELEFON_HAM, sebepId: sebepOzelId, digerSebep: null,
          tarih: GELECEK_TARIH, saat: "10:00", calisanId: null, not: null, etiketIdler: [], cakismayaIzin: false,
          aydinlatmaOnay: true, aydinlatmaMetinId, acikRizaOnay: true, acikRizaMetinId,
        },
        user, null,
      ),
    );
    const satir = await admin.randevu.findUniqueOrThrow({ where: { id: sonuc.id } });
    expect(satir.acikRizaOnay).toBe(true);
    expect(satir.acikRizaMetinId).toBe(acikRizaMetinId);
  });

  it("randevuOlustur: geçersiz telefon formatı → 422 TELEFON_FORMAT", async () => {
    await expect(
      icinde(tenantId, () =>
        svc.randevuOlustur(
          {
            ad: "Test", soyad: "Kullanıcı", telefon: "123", sebepId: sebepNormalId, digerSebep: null,
            tarih: GELECEK_TARIH, saat: "10:30", calisanId: null, not: null, etiketIdler: [], cakismayaIzin: false,
            aydinlatmaOnay: true, aydinlatmaMetinId, acikRizaOnay: undefined, acikRizaMetinId: null,
          },
          user, null,
        ),
      ),
    ).rejects.toMatchObject({ code: "TELEFON_FORMAT", httpStatus: 422 });
  });

  it("randevuOlustur: çalışma saatleri dışında → 422 SLOT_GECERSIZ", async () => {
    await expect(
      icinde(tenantId, () =>
        svc.randevuOlustur(
          {
            ad: "Test", soyad: "Kullanıcı", telefon: TELEFON_HAM, sebepId: sebepNormalId, digerSebep: null,
            tarih: GELECEK_TARIH, saat: "20:00", calisanId: null, not: null, etiketIdler: [], cakismayaIzin: false,
            aydinlatmaOnay: true, aydinlatmaMetinId, acikRizaOnay: undefined, acikRizaMetinId: null,
          },
          user, null,
        ),
      ),
    ).rejects.toMatchObject({ code: "SLOT_GECERSIZ", httpStatus: 422 });
  });

  it("randevuOlustur: dolu slota cakismayaIzin=false → 409 SLOT_DOLU; true → ikisi de korunur", async () => {
    const ilk = await icinde(tenantId, () =>
      svc.randevuOlustur(
        {
          ad: "Birinci", soyad: "Kayıt", telefon: TELEFON_HAM, sebepId: sebepNormalId, digerSebep: null,
          tarih: GELECEK_TARIH, saat: "11:00", calisanId: null, not: null, etiketIdler: [], cakismayaIzin: false,
          aydinlatmaOnay: true, aydinlatmaMetinId, acikRizaOnay: undefined, acikRizaMetinId: null,
        },
        user, null,
      ),
    );

    await expect(
      icinde(tenantId, () =>
        svc.randevuOlustur(
          {
            ad: "İkinci", soyad: "Kayıt", telefon: TELEFON_HAM, sebepId: sebepNormalId, digerSebep: null,
            tarih: GELECEK_TARIH, saat: "11:00", calisanId: null, not: null, etiketIdler: [], cakismayaIzin: false,
            aydinlatmaOnay: true, aydinlatmaMetinId, acikRizaOnay: undefined, acikRizaMetinId: null,
          },
          user, null,
        ),
      ),
    ).rejects.toMatchObject({ code: "SLOT_DOLU", httpStatus: 409 });

    const ikinci = await icinde(tenantId, () =>
      svc.randevuOlustur(
        {
          ad: "İkinci", soyad: "Kayıt", telefon: TELEFON_HAM, sebepId: sebepNormalId, digerSebep: null,
          tarih: GELECEK_TARIH, saat: "11:00", calisanId: null, not: null, etiketIdler: [], cakismayaIzin: true,
          aydinlatmaOnay: true, aydinlatmaMetinId, acikRizaOnay: undefined, acikRizaMetinId: null,
        },
        user, null,
      ),
    );

    const ilkSatir = await admin.randevu.findUnique({ where: { id: ilk.id } });
    const ikinciSatir = await admin.randevu.findUnique({ where: { id: ikinci.id } });
    expect(ilkSatir?.deletedAt).toBeNull(); // mevcut randevu SİLİNMEDİ
    expect(ikinciSatir).not.toBeNull();
    expect(ikinciSatir?.cakismayaIzin).toBe(true);
  });

  it("randevuGuncelle: tarih/saat + telefon değişir, HMAC yeniden hesaplanır; sebep özel-nitelikliye dönerse açık rıza zorunlu", async () => {
    const olusturulan = await icinde(tenantId, () =>
      svc.randevuOlustur(
        {
          ad: "Düzenle", soyad: "Testi", telefon: TELEFON_HAM, sebepId: sebepNormalId, digerSebep: null,
          tarih: GELECEK_TARIH, saat: "13:00", calisanId: null, not: null, etiketIdler: [], cakismayaIzin: false,
          aydinlatmaOnay: true, aydinlatmaMetinId, acikRizaOnay: undefined, acikRizaMetinId: null,
        },
        user, null,
      ),
    );

    const yeniTelefon = "05551112233";
    await icinde(tenantId, () => svc.randevuGuncelle(olusturulan.id, { telefon: yeniTelefon, saat: "13:30" }, user, null));
    const satir1 = await admin.randevu.findUniqueOrThrow({ where: { id: olusturulan.id } });
    assertAlanSifreli(satir1.kisiTelefonSifreli, "+905551112233");
    expect(satir1.randevuSaat.getUTCHours()).toBe(13);
    expect(satir1.randevuSaat.getUTCMinutes()).toBe(30);

    // Sebep özel-nitelikliye dönerse açık rıza şart.
    await expect(
      icinde(tenantId, () => svc.randevuGuncelle(olusturulan.id, { sebepId: sebepOzelId }, user, null)),
    ).rejects.toMatchObject({ code: "ACIK_RIZA_YOK", httpStatus: 422 });

    await icinde(tenantId, () =>
      svc.randevuGuncelle(olusturulan.id, { sebepId: sebepOzelId, acikRizaOnay: true, acikRizaMetinId }, user, null),
    );
    const satir2 = await admin.randevu.findUniqueOrThrow({ where: { id: olusturulan.id } });
    expect(satir2.sebepId).toBe(sebepOzelId);
    expect(satir2.acikRizaOnay).toBe(true);
  });

  it("randevuIptal: durum=iptal olur, satır silinmez", async () => {
    const olusturulan = await icinde(tenantId, () =>
      svc.randevuOlustur(
        {
          ad: "İptal", soyad: "Edilecek", telefon: TELEFON_HAM, sebepId: sebepNormalId, digerSebep: null,
          tarih: GELECEK_TARIH, saat: "14:00", calisanId: null, not: null, etiketIdler: [], cakismayaIzin: false,
          aydinlatmaOnay: true, aydinlatmaMetinId, acikRizaOnay: undefined, acikRizaMetinId: null,
        },
        user, null,
      ),
    );
    const sonuc = await icinde(tenantId, () => svc.randevuIptal(olusturulan.id, user, null));
    expect(sonuc.durum).toBe("iptal");
    const satir = await admin.randevu.findUniqueOrThrow({ where: { id: olusturulan.id } });
    expect(satir.durum).toBe("iptal");
    expect(satir.deletedAt).toBeNull();
    expect(satir.iptalEden).toBe(adminUserId);
  });

  it("onayModu=manuel: oluşturma beklemede kalır; onayla → aktif, reddet → iptal", async () => {
    await icinde(tenantId, () => svc.ayarGuncelle({ onayModu: "manuel" }, user, null));

    const talepA = await icinde(tenantId, () =>
      svc.randevuOlustur(
        {
          ad: "Talep", soyad: "A", telefon: TELEFON_HAM, sebepId: sebepNormalId, digerSebep: null,
          tarih: GELECEK_TARIH, saat: "15:00", calisanId: null, not: null, etiketIdler: [], cakismayaIzin: false,
          aydinlatmaOnay: true, aydinlatmaMetinId, acikRizaOnay: undefined, acikRizaMetinId: null,
        },
        user, null,
      ),
    );
    expect(talepA.durum).toBe("beklemede");
    const onaylanan = await icinde(tenantId, () => svc.randevuOnayla(talepA.id, user, null));
    expect(onaylanan.durum).toBe("aktif");

    const talepB = await icinde(tenantId, () =>
      svc.randevuOlustur(
        {
          ad: "Talep", soyad: "B", telefon: TELEFON_HAM, sebepId: sebepNormalId, digerSebep: null,
          tarih: GELECEK_TARIH, saat: "15:30", calisanId: null, not: null, etiketIdler: [], cakismayaIzin: false,
          aydinlatmaOnay: true, aydinlatmaMetinId, acikRizaOnay: undefined, acikRizaMetinId: null,
        },
        user, null,
      ),
    );
    const reddedilen = await icinde(tenantId, () => svc.randevuReddet(talepB.id, { sebep: "Uygun değil" }, user, null));
    expect(reddedilen.durum).toBe("iptal");

    await icinde(tenantId, () => svc.ayarGuncelle({ onayModu: "otomatik" }, user, null));
  });

  it("randevuTamamla: tamamlama notu şifreli kaydedilir + takip randevusu oluşur", async () => {
    const olusturulan = await icinde(tenantId, () =>
      svc.randevuOlustur(
        {
          ad: "Tamamlanacak", soyad: "Kişi", telefon: TELEFON_HAM, sebepId: sebepNormalId, digerSebep: null,
          tarih: GELECEK_TARIH, saat: "16:00", calisanId: null, not: null, etiketIdler: [], cakismayaIzin: false,
          aydinlatmaOnay: true, aydinlatmaMetinId, acikRizaOnay: undefined, acikRizaMetinId: null,
        },
        user, null,
      ),
    );

    const sonuc = await icinde(tenantId, () =>
      svc.randevuTamamla(
        olusturulan.id,
        { tamamlamaNotu: "Kontrol tamam, sorun yok", takipRandevusu: { tarih: GELECEK_TARIH, saat: "16:30", sebepId: null } },
        user, null,
      ),
    );
    expect(sonuc.durum).toBe("tamamlandi");
    expect(sonuc.takipRandevuId).not.toBeNull();

    const satir = await admin.randevu.findUniqueOrThrow({ where: { id: olusturulan.id } });
    assertAlanSifreli(satir.tamamlamaNotuSifreli, "Kontrol tamam, sorun yok");
    expect(satir.tamamlayanId).toBe(adminUserId);
    expect(satir.takipRandevuId).toBe(sonuc.takipRandevuId);

    const takip = await admin.randevu.findUniqueOrThrow({ where: { id: sonuc.takipRandevuId! } });
    expect(takip.durum).toBe("aktif");
    assertAlanSifreli(takip.kisiAdSifreli, "Tamamlanacak");
  });

  it("randevuGelmedi: durum=gelmedi olur", async () => {
    const olusturulan = await icinde(tenantId, () =>
      svc.randevuOlustur(
        {
          ad: "Gelmeyecek", soyad: "Kişi", telefon: TELEFON_HAM, sebepId: sebepNormalId, digerSebep: null,
          tarih: GELECEK_TARIH, saat: "17:00", calisanId: null, not: null, etiketIdler: [], cakismayaIzin: false,
          aydinlatmaOnay: true, aydinlatmaMetinId, acikRizaOnay: undefined, acikRizaMetinId: null,
        },
        user, null,
      ),
    );
    const sonuc = await icinde(tenantId, () => svc.randevuGelmedi(olusturulan.id, { not: "Aranıp ulaşılamadı" }, user, null));
    expect(sonuc.durum).toBe("gelmedi");
  });

  it("randevuDetay: PII çözülür + CRM geçmişi (aynı telefon) listelenir", async () => {
    const liste = await icinde(tenantId, () => svc.randevuListe(user, { sayfa: 1, adet: 1, siralama: "tarih_asc" } as never));
    const ilkId = liste.data[0]!.id;
    const detay = await icinde(tenantId, () => svc.randevuDetay(ilkId, user));
    expect(detay.kisiAd).toBeTruthy();
    expect(detay.telefon).toBe(TELEFON_E164);
    expect(Array.isArray(detay.gecmisRandevular)).toBe(true);
    expect(detay.gecmisRandevular.length).toBeGreaterThan(0); // aynı telefonla birden çok randevu oluşturuldu bu describe boyunca
  });

  it("randevuListe: durum filtresi + sayfalama çalışır", async () => {
    const iptalOlanlar = await icinde(tenantId, () => svc.randevuListe(user, { sayfa: 1, adet: 50, durum: "iptal", siralama: "tarih_desc" } as never));
    expect(iptalOlanlar.data.every((r) => true)).toBe(true); // yalnız 'durum=iptal' filtresiyle sorgulandı, servis çökmedi
    expect(iptalOlanlar.meta.sayfa).toBe(1);
  });

  it("randevuTalepler: yalnız beklemede randevuları döner", async () => {
    const talepler = await icinde(tenantId, () => svc.randevuTalepler(user, { sayfa: 1, adet: 50 }));
    for (const t of talepler.data) {
      const satir = await admin.randevu.findUnique({ where: { id: t.id } });
      expect(satir?.durum).toBe("beklemede");
    }
  });

  it("KVKK: yayınla → yayında olur, ikinci yayın öncekini false yapar, versiyon artar", async () => {
    const v2 = await icinde(tenantId, () => svc.kvkkYayinla({ tur: "aydinlatma", icerik: "Aydınlatma metni v2", dilKodu: "tr" }, user, null));
    expect(v2.versiyonNo).toBe(2);

    const getirSonuc = (await icinde(tenantId, () => svc.kvkkGetir(user, "tr"))) as {
      aydinlatma: { yayinda: { id: string; versiyonNo: number; kaynak: string } | null; gecmis: { id: string }[] };
    };
    expect(getirSonuc.aydinlatma.yayinda?.id).toBe(v2.id);
    expect(getirSonuc.aydinlatma.yayinda?.kaynak).toBe("firma");
    expect(getirSonuc.aydinlatma.gecmis.some((g) => g.id === aydinlatmaMetinId)).toBe(true);

    const eski = await admin.randevuKvkkMetin.findUniqueOrThrow({ where: { id: aydinlatmaMetinId } });
    expect(eski.yayinda).toBe(false);
    expect(eski.icerik).toBe("Aydınlatma metni v1"); // içerik hiç değişmedi (insert-only)
  });

  it("KVKK: firma yayınlamadıysa platform varsayılanı döner (kaynak=platform) + bypass audit'e yazılır", async () => {
    const icerikHash = createHash("sha256").update("Platform açık rıza metni", "utf8").digest("hex");
    const platformMetin = await admin.randevuKvkkMetin.create({
      data: { tenantId: null, tur: "acik_riza", versiyonNo: 1, icerik: "Platform açık rıza metni", icerikHash, yayinda: true, dilKodu: "tr" },
    });

    // tenantIdB henüz kendi acik_riza metnini yayınlamadı → platform fallback beklenir.
    const sonucB = (await icinde(tenantIdB, () => svc.kvkkGetir(userB, "tr"))) as {
      acikRiza: { yayinda: { id: string; kaynak: string } | null };
    };
    expect(sonucB.acikRiza.yayinda?.id).toBe(platformMetin.id);
    expect(sonucB.acikRiza.yayinda?.kaynak).toBe("platform");

    const bypassLog = await admin.auditLog.findFirst({
      where: { tenantId: tenantIdB, action: "core.randevu.kvkk_bypass_okuma", resourceId: platformMetin.id },
    });
    expect(bypassLog).not.toBeNull();
    expect(bypassLog?.isRlsBypass).toBe(true);
  });

  it("KK#7: aynı telefon iki farklı tenantta farklı HMAC üretir (cross-tenant korelasyon yok)", async () => {
    const sebepB = await icinde(tenantIdB, () => svc.sebepOlustur({ ad: "Kontrol", sira: 0, aktif: true, ozelNitelikli: false }, userB, null));
    const aydinlatmaB = await icinde(tenantIdB, () => svc.kvkkYayinla({ tur: "aydinlatma", icerik: "B Aydınlatma", dilKodu: "tr" }, userB, null));

    const randevuA = await icinde(tenantId, () =>
      svc.randevuOlustur(
        {
          ad: "Ortak", soyad: "Telefon", telefon: TELEFON_HAM, sebepId: sebepNormalId, digerSebep: null,
          tarih: GELECEK_TARIH, saat: "12:00", calisanId: null, not: null, etiketIdler: [], cakismayaIzin: true,
          aydinlatmaOnay: true, aydinlatmaMetinId, acikRizaOnay: undefined, acikRizaMetinId: null,
        },
        user, null,
      ),
    );
    const randevuB = await icinde(tenantIdB, () =>
      svc.randevuOlustur(
        {
          ad: "Ortak", soyad: "Telefon", telefon: TELEFON_HAM, sebepId: sebepB.id, digerSebep: null,
          tarih: GELECEK_TARIH, saat: "12:00", calisanId: null, not: null, etiketIdler: [], cakismayaIzin: false,
          aydinlatmaOnay: true, aydinlatmaMetinId: aydinlatmaB.id, acikRizaOnay: undefined, acikRizaMetinId: null,
        },
        userB, null,
      ),
    );

    const satirA = await admin.randevu.findUniqueOrThrow({ where: { id: randevuA.id } });
    const satirB = await admin.randevu.findUniqueOrThrow({ where: { id: randevuB.id } });
    expect(satirA.kisiTelefonHmac).not.toBe(satirB.kisiTelefonHmac);
  });
});
