/**
 * Randevu n8n — N2: uçlar + guard + K1 + KVKK erişim logu (prd-randevu-n8n.md §10 "N2").
 * randevu-r4-public deseni: gerçek Postgres + gerçek CryptoService; servis/guard
 * doğrudan çağrılır (bu kod tabanında supertest e2e emsali yok).
 *
 * KK-N2.1 yetkisiz numara → 403 · KK-N2.2 iptal telefon+tarih >1 → BELIRSIZ ·
 * KK-N2.3 gün-blokla iptalEt'siz iptal ETMEZ, veri döndürür · KK-N2.4 her hassas
 * erişim audit_log'a kim/ne zaman/hangi veri yazar. + N8nKeyGuard (yok/geçerli/iptal).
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
import { N8nKeyGuard } from "../src/modules/randevu/n8n/n8n-key.guard";
import { haftaGunu, tarihStringToDate } from "../src/modules/randevu/lib/istanbul-time";
import type { CurrentUser } from "../src/common/decorators/current-user.decorator";

const SLUG = "__randevu_n8n_n2__";
const GELECEK = "2027-05-04"; // Salı
const YETKILI_HAM = "0555 111 22 33";
const YETKILI_E164 = "+905551112233";
const YETKISIZ = "+905559998877";
const MUSTERI_A = "+905321110001";

let admin: PrismaClient;
let prismaService: PrismaService;
let svc: RandevuService;
let audit: AuditService;
let guard: N8nKeyGuard;
let tenantId: string;
let user: CurrentUser;
let aydinlatmaId: string;
let sebepId: string;

function fakeCtx(req: Partial<Request>): ExecutionContext {
  return { switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({}) }) } as unknown as ExecutionContext;
}
function icinde<T>(fn: () => Promise<T>): Promise<T> {
  return runWithTenant(tenantId, fn);
}

async function temizle(): Promise<void> {
  const t = await admin.tenant.findFirst({ where: { slug: SLUG }, select: { id: true } });
  if (!t) return;
  await admin.randevu.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuYetkiliTelefon.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuN8nKey.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuKvkkMetin.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuSebep.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuTatil.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuCalismaSaati.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuAyar.deleteMany({ where: { tenantId: t.id } });
  await admin.entitlement.deleteMany({ where: { tenantId: t.id } });
  await admin.auditLog.deleteMany({ where: { tenantId: t.id } });
  await admin.user.deleteMany({ where: { tenantId: t.id } });
  await admin.tenant.delete({ where: { id: t.id } });
}

beforeAll(async () => {
  admin = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_ADMIN } } });
  await admin.$connect();
  await temizle();

  const tenant = await admin.tenant.create({ data: { ad: "n8n N2 Firma", slug: SLUG, kullaniciLimiti: 5 } });
  tenantId = tenant.id;
  await admin.entitlement.create({ data: { tenantId, capabilityKey: "randevu.n8n_api.*" } });
  const adminUser = await admin.user.create({ data: { tenantId, eposta: "admin@n8n-n2.local", ad: "N2 Admin", rol: "tenant_admin" } });
  user = { userId: adminUser.id, tenantId, role: "tenant_admin" };

  prismaService = new PrismaService();
  await prismaService.onModuleInit();
  const rlsBypass = new RlsBypassService(prismaService);
  const crypto = new CryptoService(prismaService, rlsBypass, new EnvKekProvider());
  audit = new AuditService(prismaService);
  const fakeRealtime = { emitToTenant() {}, emitToUser() {}, emitToPlatform() {}, revokeSession() {} } as unknown as RealtimeService;
  svc = new RandevuService(prismaService, crypto, audit, fakeRealtime);
  guard = new N8nKeyGuard(prismaService, audit);

  // Ayar: spam kapalı (aynı müşteriye 2 randevu kurabilmek için), otomatik onay.
  await icinde(() => svc.ayarGuncelle({ spamPenceresiGun: 0, onayModu: "otomatik" }, user, null));
  const gun = haftaGunu(tarihStringToDate(GELECEK));
  await icinde(() => svc.calismaSaatleriGuncelle({ aralikar: [{ gun, baslangic: "09:00", bitis: "18:00" }] }, user, null));
  const ayd = await icinde(() => svc.kvkkYayinla({ tur: "aydinlatma", icerik: "Aydınlatma v1", dilKodu: "tr" }, user, null));
  aydinlatmaId = ayd.id;
  const sebep = await icinde(() => svc.sebepOlustur({ ad: "Muayene", sira: 0, aktif: true, ozelNitelikli: false }, user, null));
  sebepId = sebep.id;
  await icinde(() => svc.yetkiliTelefonEkle({ telefon: YETKILI_HAM, ad: "Dr. Yetkili", aktif: true }, user, null));
});

afterAll(async () => {
  await temizle();
  await admin.$disconnect();
  await prismaService.onModuleDestroy();
});

function olusturDto(over: Record<string, unknown> = {}) {
  return {
    talepEdenTelefon: YETKILI_E164,
    ad: "Ayşe",
    soyad: "Yılmaz",
    telefon: MUSTERI_A,
    sebepId,
    digerSebep: null,
    tarih: GELECEK,
    saat: "09:00",
    calisanId: null,
    not: null,
    etiketIdler: [],
    aydinlatmaOnay: true,
    aydinlatmaMetinId: aydinlatmaId,
    acikRizaOnay: undefined,
    acikRizaMetinId: null,
    ...over,
  } as never;
}

describe("Randevu n8n — N2 uçlar + guard + K1 + KVKK log", () => {
  describe("N8nKeyGuard", () => {
    let hamKey: string;

    it("anahtar yoksa 401 N8N_KEY_GECERSIZ", async () => {
      await expect(guard.canActivate(fakeCtx({ headers: {}, method: "POST" }))).rejects.toMatchObject({
        code: "N8N_KEY_GECERSIZ",
      });
    });

    it("geçerli anahtar → req.n8n.tenantId set edilir", async () => {
      const uretim = await svc.n8nKeyUret(tenantId, { userId: user.userId }, null);
      hamKey = uretim.apiKey;
      const req: Partial<Request> = { headers: { "x-api-key": hamKey }, method: "POST" };
      const sonuc = await guard.canActivate(fakeCtx(req));
      expect(sonuc).toBe(true);
      expect(req.n8n?.tenantId).toBe(tenantId);
    });

    it("iptal edilmiş anahtar → 401", async () => {
      await svc.n8nKeyIptal(tenantId, { userId: user.userId }, null);
      await expect(
        guard.canActivate(fakeCtx({ headers: { "x-api-key": hamKey }, method: "POST" })),
      ).rejects.toMatchObject({ code: "N8N_KEY_GECERSIZ" });
    });
  });

  describe("yetki-kontrol (§5.1)", () => {
    it("yetkili numara → { yetkili:true, ad }", async () => {
      const r = await svc.n8nYetkiKontrol(tenantId, YETKILI_E164, null);
      expect(r).toMatchObject({ yetkili: true, ad: "Dr. Yetkili" });
    });
    it("yetkisiz numara → { yetkili:false, ad:null }", async () => {
      const r = await svc.n8nYetkiKontrol(tenantId, YETKISIZ, null);
      expect(r).toMatchObject({ yetkili: false, ad: null });
    });
  });

  describe("KK-N2.1 K1 — yetkisiz talepEdenTelefon → 403", () => {
    it("ara yetkisiz numarayla 403 YETKISIZ_TELEFON", async () => {
      await expect(
        svc.n8nRandevuAra(tenantId, { talepEdenTelefon: YETKISIZ, tip: "telefon", telefon: MUSTERI_A, sayfa: 1, adet: 20 }, null),
      ).rejects.toMatchObject({ code: "YETKISIZ_TELEFON" });
    });
    it("oluştur yetkisiz numarayla 403", async () => {
      await expect(
        svc.n8nRandevuOlustur(tenantId, olusturDto({ talepEdenTelefon: YETKISIZ }), null),
      ).rejects.toMatchObject({ code: "YETKISIZ_TELEFON" });
    });
  });

  describe("oluştur (§5.2) — kaynak='n8n', KVKK log", () => {
    it("randevu oluşur, kaynak='n8n', createdBy=NULL, erişim logu yazılır (KK-N2.4)", async () => {
      const sonuc = await svc.n8nRandevuOlustur(tenantId, olusturDto({ saat: "09:00" }), null);
      expect(sonuc.durum).toBe("aktif");

      const kayit = await admin.randevu.findUnique({ where: { id: sonuc.id } });
      expect(kayit!.kaynak).toBe("n8n");
      expect(kayit!.createdBy).toBeNull();

      const log = await admin.auditLog.findFirst({
        where: { tenantId, action: "randevu.n8n.olustur", resourceId: null },
        orderBy: { createdAt: "desc" },
      });
      const meta = log!.newValue as Record<string, unknown>;
      expect(meta.yetkiliTelefonHmac).toBeTruthy();
      expect(meta.yetkiliAd).toBe("Dr. Yetkili");
      expect((meta.donenKayitIdler as string[])).toContain(sonuc.id);
    });
  });

  describe("KK-N2.2 iptal telefon+tarih >1 → BELIRSIZ", () => {
    it("aynı müşteri aynı gün 2 randevu → telefon+tarih iptalinde BELIRSIZ + adaylar", async () => {
      // 09:00 zaten oluştu; 10:00 ekle (spam kapalı, farklı slot → EXCLUDE muaf).
      await svc.n8nRandevuOlustur(tenantId, olusturDto({ saat: "10:00" }), null);

      try {
        await svc.n8nRandevuIptal(tenantId, { talepEdenTelefon: YETKILI_E164, telefon: MUSTERI_A, tarih: GELECEK }, null);
        throw new Error("BELIRSIZ beklendi");
      } catch (e) {
        const hata = e as { code?: string; details?: { adaylar?: unknown[] } };
        expect(hata.code).toBe("BELIRSIZ");
        expect(hata.details?.adaylar?.length).toBe(2);
      }
    });

    it("id ile iptal çalışır (iptal_eden=NULL) + KVKK log", async () => {
      const olustur = await svc.n8nRandevuOlustur(tenantId, olusturDto({ saat: "11:00", telefon: "+905321110099" }), null);
      const iptal = await svc.n8nRandevuIptal(tenantId, { talepEdenTelefon: YETKILI_E164, id: olustur.id }, null);
      expect(iptal.durum).toBe("iptal");
      const kayit = await admin.randevu.findUnique({ where: { id: olustur.id } });
      expect(kayit!.iptalEden).toBeNull();

      const log = await admin.auditLog.findFirst({ where: { tenantId, action: "randevu.n8n.iptal" }, orderBy: { createdAt: "desc" } });
      expect((log!.newValue as Record<string, unknown>).yetkiliTelefonHmac).toBeTruthy();
    });
  });

  describe("ara (§5.4) — modlar + KVKK log", () => {
    it("tip=telefon PII çözülü döner (E.164)", async () => {
      const r = await svc.n8nRandevuAra(tenantId, { talepEdenTelefon: YETKILI_E164, tip: "telefon", telefon: MUSTERI_A, sayfa: 1, adet: 20 }, null);
      expect(r.randevular.length).toBeGreaterThanOrEqual(1);
      expect(r.randevular[0]!.telefon).toBe(MUSTERI_A);
      expect(r.randevular[0]!.ad).toBe("Ayşe");
    });
    it("tip=isim tarih penceresi yoksa 422 ISIM_ARAMA_PENCERE_ZORUNLU", async () => {
      await expect(
        svc.n8nRandevuAra(tenantId, { talepEdenTelefon: YETKILI_E164, tip: "isim", q: "Ayşe", sayfa: 1, adet: 20 }, null),
      ).rejects.toMatchObject({ code: "ISIM_ARAMA_PENCERE_ZORUNLU" });
    });
    it("tip=isim pencereyle TR-duyarsız substring bulur", async () => {
      const r = await svc.n8nRandevuAra(
        tenantId,
        { talepEdenTelefon: YETKILI_E164, tip: "isim", q: "ayşe", baslangic: GELECEK, bitis: GELECEK, sayfa: 1, adet: 20 },
        null,
      );
      expect(r.randevular.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe("KK-N2.3 gün-blokla — iptalEt'siz iptal ETMEZ, veri döndürür", () => {
    it("iptalEt=false → tatil oluşur, randevular korunur, veri döner", async () => {
      const r = await svc.n8nGunBlokla(tenantId, { talepEdenTelefon: YETKILI_E164, tarih: GELECEK, aciklama: "Test blok", iptalEt: false }, null);
      expect(r.bloklandi).toBe(true);
      expect(r.iptalEdilenSayisi).toBeNull();
      expect(r.etkilenenRandevular.length).toBeGreaterThanOrEqual(1);

      // Tatil kaydı gerçekten oluştu.
      const tatil = await admin.randevuTatil.findFirst({ where: { tenantId, tarih: tarihStringToDate(GELECEK) } });
      expect(tatil).not.toBeNull();

      // Randevular hâlâ aktif/beklemede (iptal edilmedi).
      const aktifSayi = await admin.randevu.count({
        where: { tenantId, randevuTarih: tarihStringToDate(GELECEK), durum: { in: ["beklemede", "aktif"] } },
      });
      expect(aktifSayi).toBeGreaterThanOrEqual(1);
    });

    it("iptalEt=true → o günün randevuları iptal edilir", async () => {
      const r = await svc.n8nGunBlokla(tenantId, { talepEdenTelefon: YETKILI_E164, tarih: GELECEK, aciklama: null, iptalEt: true }, null);
      expect(typeof r.iptalEdilenSayisi).toBe("number");
      const aktifSayi = await admin.randevu.count({
        where: { tenantId, randevuTarih: tarihStringToDate(GELECEK), durum: { in: ["beklemede", "aktif"] } },
      });
      expect(aktifSayi).toBe(0);
    });

    it("gün bloğunu kaldır → 200; tekrar kaldır → 404 BLOK_YOK", async () => {
      const r = await svc.n8nGunBlokKaldir(tenantId, GELECEK, YETKILI_E164, null);
      expect(r.bloklandi).toBe(false);
      await expect(svc.n8nGunBlokKaldir(tenantId, GELECEK, YETKILI_E164, null)).rejects.toMatchObject({ code: "BLOK_YOK" });
    });
  });

  describe("rapor (§5.5) — K1 + KVKK log (Dengeli model Rev 0.5)", () => {
    it("yetkili numarayla özet KPI döner + randevu.n8n.rapor logu yazılır", async () => {
      const r = await svc.n8nRapor(tenantId, { talepEdenTelefon: YETKILI_E164, detay: false }, null);
      expect(r.kpi).toHaveProperty("toplam");
      expect(r.kpi).toHaveProperty("iptal");
      const log = await admin.auditLog.findFirst({
        where: { tenantId, action: "randevu.n8n.rapor" },
        orderBy: { createdAt: "desc" },
      });
      expect((log!.newValue as Record<string, unknown>).yetkiliTelefonHmac).toBeTruthy();
    });
    it("yetkisiz numara → 403 YETKISIZ_TELEFON", async () => {
      await expect(
        svc.n8nRapor(tenantId, { talepEdenTelefon: YETKISIZ, detay: false }, null),
      ).rejects.toMatchObject({ code: "YETKISIZ_TELEFON" });
    });
  });

  describe("katalog okumaları (§5.8) — Dengeli: çağrı telefonu zorunlu + log, reddetmez", () => {
    it("yetkili numarayla müsait-günler döner + randevu.n8n.katalog logu yazılır", async () => {
      const r = await svc.n8nMusaitGunler(tenantId, YETKILI_E164, null);
      expect(Array.isArray(r.gunler)).toBe(true);
      const log = await admin.auditLog.findFirst({
        where: { tenantId, action: "randevu.n8n.katalog" },
        orderBy: { createdAt: "desc" },
      });
      expect((log!.newValue as Record<string, unknown>).cagiranHmac).toBeTruthy();
      expect((log!.newValue as Record<string, unknown>).uc).toBe("musait-gunler");
    });
    it("YETKİSİZ (müşteri) numara da katalog okuyabilir — 403 ATMAZ", async () => {
      await expect(svc.n8nSebepler(tenantId, "tr", MUSTERI_A, null)).resolves.toBeDefined();
      await expect(svc.n8nDiller(tenantId, MUSTERI_A, null)).resolves.toBeDefined();
    });
    it("geçersiz telefon biçimi → 422 TELEFON_FORMAT", async () => {
      await expect(svc.n8nMusaitGunler(tenantId, "abc", null)).rejects.toMatchObject({ code: "TELEFON_FORMAT" });
    });
  });
});
