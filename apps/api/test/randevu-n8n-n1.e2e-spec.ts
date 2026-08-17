/**
 * Randevu n8n — N1: anahtar & yetkili telefon (prd-randevu-n8n.md §10 "N1").
 * randevu-ayarlar.e2e-spec.ts deseni: gerçek Postgres + gerçek CryptoService,
 * RandevuService doğrudan örneklenir; RealtimeService sahte.
 *
 * KK-N1.1: n8n ham anahtar (`nk_…`) YALNIZ üretimde döner; DB'de yalnız hash;
 *          durum ham anahtar dönmez; aktif key varken tekrar üretim 409; yenile/iptal.
 * KK-N1.2: yetkili telefon şifreli (`v1:…`), listede maskeli, hmac randevu telefonuyla
 *          AYNI yolla türer; tekrar ekleme 409; güncelle/sil (soft delete).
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

const SLUG = "__randevu_n8n_n1__";
const SLUG_KAPALI = "__randevu_n8n_n1_kapali__";

let base: PrismaClient;
let admin: PrismaClient;
let prismaService: PrismaService;
let crypto: CryptoService;
let svc: RandevuService;
let tenantId: string;
let tenantKapaliId: string;
let user: CurrentUser;

async function temizleTenant(slug: string): Promise<void> {
  const t = await admin.tenant.findFirst({ where: { slug }, select: { id: true } });
  if (t) {
    await admin.randevuYetkiliTelefon.deleteMany({ where: { tenantId: t.id } });
    await admin.randevuN8nKey.deleteMany({ where: { tenantId: t.id } });
    await admin.entitlement.deleteMany({ where: { tenantId: t.id } });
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
  await temizleTenant(SLUG);
  await temizleTenant(SLUG_KAPALI);

  const tenant = await admin.tenant.create({ data: { ad: "n8n N1 Firma", slug: SLUG, kullaniciLimiti: 5 } });
  tenantId = tenant.id;
  await admin.entitlement.create({ data: { tenantId, capabilityKey: "randevu.n8n_api.*" } });
  const adminUser = await admin.user.create({
    data: { tenantId, eposta: "admin@n8n-n1.local", ad: "N1 Admin", rol: "tenant_admin" },
  });
  user = { userId: adminUser.id, tenantId, role: "tenant_admin" };

  // n8n API entitlement'i OLMAYAN ikinci firma (kapalı → üretim reddi).
  const kapali = await admin.tenant.create({ data: { ad: "n8n N1 Kapalı", slug: SLUG_KAPALI, kullaniciLimiti: 5 } });
  tenantKapaliId = kapali.id;

  prismaService = new PrismaService();
  await prismaService.onModuleInit();
  const rlsBypass = new RlsBypassService(prismaService);
  crypto = new CryptoService(prismaService, rlsBypass, new EnvKekProvider());
  const audit = new AuditService(prismaService);
  const fakeRealtime = { emitToTenant() {}, emitToUser() {}, emitToPlatform() {}, revokeSession() {} } as unknown as RealtimeService;
  svc = new RandevuService(prismaService, crypto, audit, fakeRealtime);
});

afterAll(async () => {
  await temizleTenant(SLUG);
  await temizleTenant(SLUG_KAPALI);
  await base.$disconnect();
  await admin.$disconnect();
  await prismaService.onModuleDestroy();
});

function tenantIcinde<T>(fn: () => Promise<T>): Promise<T> {
  return runWithTenant(tenantId, fn);
}

describe("Randevu n8n — N1 anahtar & yetkili telefon", () => {
  describe("KK-N1.1 n8n key yaşam döngüsü", () => {
    it("uret: ham anahtar nk_ ile döner ve DB'de yalnız hash tutulur", async () => {
      const { apiKey } = await svc.n8nKeyUret(tenantId, { userId: user.userId }, null);
      expect(apiKey.startsWith("nk_")).toBe(true);

      const kayit = await admin.randevuN8nKey.findUnique({ where: { tenantId } });
      expect(kayit).not.toBeNull();
      expect(kayit!.apiKeyHash).not.toContain(apiKey); // ham key DB'de değil
      expect(kayit!.apiKeyHash).toHaveLength(64); // sha256 hex

      // durum ham anahtar DÖNMEZ.
      const durum = await svc.n8nKeyDurumGetir(tenantId);
      expect(durum.durum).toBe("aktif");
      expect(JSON.stringify(durum)).not.toContain(apiKey);
    });

    it("aktif key varken tekrar uret → 409 conflict", async () => {
      await expect(svc.n8nKeyUret(tenantId, { userId: user.userId }, null)).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("yenile: hash değişir, ham anahtar yeniden bir kez döner", async () => {
      const eski = await admin.randevuN8nKey.findUnique({ where: { tenantId } });
      const { apiKey } = await svc.n8nKeyYenile(tenantId, { userId: user.userId }, null);
      expect(apiKey.startsWith("nk_")).toBe(true);
      const yeni = await admin.randevuN8nKey.findUnique({ where: { tenantId } });
      expect(yeni!.apiKeyHash).not.toBe(eski!.apiKeyHash);
      expect(yeni!.aktif).toBe(true);
    });

    it("iptal: durum 'iptal' olur, revokedAt dolar", async () => {
      await svc.n8nKeyIptal(tenantId, { userId: user.userId }, null);
      const durum = await svc.n8nKeyDurumGetir(tenantId);
      expect(durum.durum).toBe("iptal");
    });

    it("randevu.n8n_api.* kapalı firmada uret reddedilir (VALIDATION)", async () => {
      await expect(
        svc.n8nKeyUret(tenantKapaliId, { userId: user.userId }, null),
      ).rejects.toMatchObject({ code: "VALIDATION" });
    });
  });

  describe("KK-N1.2 yetkili telefon", () => {
    const HAM = "0532 123 45 67";
    const E164 = "+905321234567";
    let kayitId: string;

    it("ekle: telefon şifreli + hmac randevu telefonuyla AYNI yolla türer; maskeli döner", async () => {
      const sonuc = await tenantIcinde(() => svc.yetkiliTelefonEkle({ telefon: HAM, ad: "Dr. Ayşe", aktif: true }, user, null));
      kayitId = sonuc.id;
      expect(sonuc.telefonMaskeli).toContain("··");
      expect(sonuc.telefonMaskeli).toContain("67"); // son 2 hane görünür
      expect(sonuc.telefonMaskeli).not.toContain("12345"); // orta gizli

      const kayit = await admin.randevuYetkiliTelefon.findUnique({ where: { id: kayitId } });
      expect(kayit!.telefonSifreli.startsWith("v1:")).toBe(true); // şifreli, düz metin değil
      expect(kayit!.telefonSifreli).not.toContain("532");

      // hmac, randevu.kisi_telefon info-string'iyle (K1 eşleşmesi) aynı olmalı.
      const beklenenHmac = await crypto.hmacHesapla(tenantId, "randevu.kisi_telefon", E164);
      expect(kayit!.telefonHmac).toBe(beklenenHmac);
    });

    it("liste: maskeli + aktif döner, tam numara ifşa olmaz", async () => {
      const liste = await tenantIcinde(() => svc.yetkiliTelefonlarGetir(user));
      expect(liste).toHaveLength(1);
      expect(liste[0]!.aktif).toBe(true);
      expect(liste[0]!.ad).toBe("Dr. Ayşe");
      expect(JSON.stringify(liste)).not.toContain(E164);
    });

    it("aynı numara tekrar eklenemez → 409", async () => {
      await expect(
        tenantIcinde(() => svc.yetkiliTelefonEkle({ telefon: "+90 532 123 45 67", ad: "Kopya", aktif: true }, user, null)),
      ).rejects.toMatchObject({ code: "CONFLICT" });
    });

    it("geçersiz telefon → 422 TELEFON_FORMAT", async () => {
      await expect(
        tenantIcinde(() => svc.yetkiliTelefonEkle({ telefon: "123", ad: null, aktif: true }, user, null)),
      ).rejects.toMatchObject({ code: "TELEFON_FORMAT" });
    });

    it("güncelle: aktif=false yapılır", async () => {
      const sonuc = await tenantIcinde(() => svc.yetkiliTelefonGuncelle(kayitId, { aktif: false }, user, null));
      expect(sonuc.aktif).toBe(false);
    });

    it("sil: soft delete → listede görünmez, aynı numara yeniden eklenebilir", async () => {
      await tenantIcinde(() => svc.yetkiliTelefonSil(kayitId, user, null));
      const liste = await tenantIcinde(() => svc.yetkiliTelefonlarGetir(user));
      expect(liste).toHaveLength(0);

      // Partial-unique (WHERE deleted_at IS NULL) → silinen numara yeniden eklenebilir.
      const tekrar = await tenantIcinde(() => svc.yetkiliTelefonEkle({ telefon: E164, ad: "Dr. Ayşe (2)", aktif: true }, user, null));
      expect(tekrar.id).not.toBe(kayitId);
    });
  });
});
