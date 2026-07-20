/**
 * Randevu R3 — "KVKK sürümleme + çoklu dil" ispat testleri (PRD "Faz Planı R3",
 * dosyalar/prd-randevu.md v1.9 §Notlar #27, §6b). GERÇEK Postgres + doğrudan
 * servis örnekleme (randevu-r2.e2e-spec.ts ile aynı desen).
 *
 * Kapsam: (a) dil başına bağımsız sürüm sayacı + (tenant,tur,dil) başına tek
 * `yayinda`; (b) bir randevunun `aydinlatma_metin_id`'sinden onaylanan metnin
 * birebir geri üretilmesi (insert-only — yeni sürüm yayınlansa da eski satır
 * değişmez); (c) platform varsayılan KVKK metni yazma ucu (super_admin,
 * `tenant_id NULL`, `prisma.admin`, audit'li) + firma fallback okuması.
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

const SLUG = "__randevu_r3_kvkk__";
const GELECEK_TARIH = "2027-03-01";
const TELEFON_HAM = "05327825724";

let admin: PrismaClient;
let prismaService: PrismaService;
let svc: RandevuService;
let tenantId: string;
let user: CurrentUser;

async function temizleTenant(): Promise<void> {
  const t = await admin.tenant.findFirst({ where: { slug: SLUG }, select: { id: true } });
  if (!t) return;
  await admin.randevuEtiketIliskisi.deleteMany({ where: { tenantId: t.id } });
  await admin.randevu.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuKvkkMetin.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuSebep.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuCalismaSaati.deleteMany({ where: { tenantId: t.id } });
  await admin.randevuAyar.deleteMany({ where: { tenantId: t.id } });
  await admin.auditLog.deleteMany({ where: { tenantId: t.id } });
  await admin.user.deleteMany({ where: { tenantId: t.id } });
  await admin.tenant.delete({ where: { id: t.id } });
}

async function temizlePlatform(): Promise<void> {
  await admin.randevuKvkkMetin.deleteMany({ where: { tenantId: null, dilKodu: { in: ["tr", "en"] } } });
  await admin.auditLog.deleteMany({ where: { tenantId: null, action: "randevu.kvkk_varsayilan.yayinla" } });
}

async function temizle(): Promise<void> {
  // Platform satırları (tenantId NULL) bu tenant'ın kullanıcısını createdBy olarak
  // referans alabilir (kvkkVarsayilanYayinla testi) — kullanıcı silinmeden önce temizlenmeli.
  await temizlePlatform();
  await temizleTenant();
}

function icinde<T>(fn: () => Promise<T>): Promise<T> {
  return runWithTenant(tenantId, fn);
}

beforeAll(async () => {
  admin = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_ADMIN } } });
  await admin.$connect();
  await temizle();

  const tenant = await admin.tenant.create({ data: { ad: "Randevu R3 KVKK Firma", slug: SLUG, kullaniciLimiti: 5 } });
  tenantId = tenant.id;
  const adminUser = await admin.user.create({
    data: { tenantId, eposta: "admin@randevu-r3-kvkk.local", ad: "R3 Admin", rol: "tenant_admin" },
  });
  user = { userId: adminUser.id, tenantId, role: "tenant_admin" };

  prismaService = new PrismaService();
  await prismaService.onModuleInit();
  const rlsBypass = new RlsBypassService(prismaService);
  const kekProvider = new EnvKekProvider();
  const crypto = new CryptoService(prismaService, rlsBypass, kekProvider);
  const auditSvc = new AuditService(prismaService);
  const fakeRealtime = { emitToTenant() {}, emitToUser() {}, emitToPlatform() {}, revokeSession() {} } as unknown as RealtimeService;

  svc = new RandevuService(prismaService, crypto, auditSvc, fakeRealtime);

  const { haftaGunu, tarihStringToDate } = await import("../src/modules/randevu/lib/istanbul-time");
  const gun = haftaGunu(tarihStringToDate(GELECEK_TARIH));
  await icinde(() => svc.calismaSaatleriGuncelle({ aralikar: [{ gun, baslangic: "09:00", bitis: "18:00" }] }, user, null));
});

afterAll(async () => {
  await temizle();
  await admin.$disconnect();
  await prismaService.onModuleDestroy();
});

describe("Randevu R3 — KVKK sürümleme + çoklu dil", () => {
  it("dil başına bağımsız sürüm sayacı: tr ve en birbirinden etkilenmez", async () => {
    const tr1 = await icinde(() => svc.kvkkYayinla({ tur: "aydinlatma", icerik: "TR v1", dilKodu: "tr" }, user, null));
    expect(tr1.versiyonNo).toBe(1);
    const en1 = await icinde(() => svc.kvkkYayinla({ tur: "aydinlatma", icerik: "EN v1", dilKodu: "en" }, user, null));
    expect(en1.versiyonNo).toBe(1); // en, tr'den bağımsız — kendi sayacıyla 1'den başlar

    const tr2 = await icinde(() => svc.kvkkYayinla({ tur: "aydinlatma", icerik: "TR v2", dilKodu: "tr" }, user, null));
    expect(tr2.versiyonNo).toBe(2); // tr artar

    const enTekrar = await admin.randevuKvkkMetin.findUnique({ where: { id: en1.id } });
    expect(enTekrar?.versiyonNo).toBe(1); // en, tr'nin yeni sürümünden etkilenmedi
    expect(enTekrar?.yayinda).toBe(true); // (tenant,tur,dil) başına tek yayında — en kendi dilinde hâlâ yayında

    const trEski = await admin.randevuKvkkMetin.findUnique({ where: { id: tr1.id } });
    expect(trEski?.yayinda).toBe(false); // tr'nin eski sürümü yayından düştü

    const getirTr = (await icinde(() => svc.kvkkGetir(user, "tr"))) as {
      aydinlatma: { yayinda: { id: string } | null };
    };
    expect(getirTr.aydinlatma.yayinda?.id).toBe(tr2.id);

    const getirEn = (await icinde(() => svc.kvkkGetir(user, "en"))) as {
      aydinlatma: { yayinda: { id: string } | null };
    };
    expect(getirEn.aydinlatma.yayinda?.id).toBe(en1.id);
  });

  it("birebir geri üretim ispatı: randevunun aydinlatma_metin_id'si onaylanan içeriği değişmeden korur", async () => {
    const sebep = await icinde(() => svc.sebepOlustur({ ad: "R3 Kontrol", sira: 0, aktif: true, ozelNitelikli: false }, user, null));
    const aydinlatma = await icinde(() =>
      svc.kvkkYayinla({ tur: "aydinlatma", icerik: "Onaylanan aydınlatma metni — v1", dilKodu: "tr" }, user, null),
    );
    const beklenenHash = createHash("sha256").update("Onaylanan aydınlatma metni — v1", "utf8").digest("hex");
    expect(aydinlatma.id).toBeTruthy();

    const randevu = await icinde(() =>
      svc.randevuOlustur(
        {
          ad: "İspat",
          soyad: "Testi",
          telefon: TELEFON_HAM,
          sebepId: sebep.id,
          digerSebep: null,
          tarih: GELECEK_TARIH,
          saat: "11:00",
          calisanId: null,
          not: null,
          etiketIdler: [],
          cakismayaIzin: false,
          aydinlatmaOnay: true,
          aydinlatmaMetinId: aydinlatma.id,
          acikRizaOnay: undefined,
          acikRizaMetinId: null,
        },
        user,
        null,
      ),
    );

    const detay = (await icinde(() => svc.randevuDetay(randevu.id, user))) as {
      kvkk: { aydinlatma: { metinId: string | null } };
    };
    const onaylananMetinId = detay.kvkk.aydinlatma.metinId;
    expect(onaylananMetinId).toBe(aydinlatma.id);

    // Onay verildikten SONRA firma yeni bir sürüm yayınlasa bile...
    await icinde(() => svc.kvkkYayinla({ tur: "aydinlatma", icerik: "Yeni sürüm — v2", dilKodu: "tr" }, user, null));

    // ...onaylanan satır (insert-only) birebir aynı kalır — ispat.
    const onaylananSatir = await admin.randevuKvkkMetin.findUniqueOrThrow({ where: { id: onaylananMetinId! } });
    expect(onaylananSatir.icerik).toBe("Onaylanan aydınlatma metni — v1");
    expect(onaylananSatir.icerikHash).toBe(beklenenHash);
    expect(onaylananSatir.yayinda).toBe(false); // artık yayında değil ama İÇERİK değişmedi
  });

  it("platform varsayılan KVKK: yazma ucu yeni değişmez sürüm üretir + firma fallback bunu okur", async () => {
    const v1 = await svc.kvkkVarsayilanYayinla({ tur: "acik_riza", icerik: "Platform açık rıza v1", dilKodu: "tr" }, user, null);
    expect(v1.versiyonNo).toBe(1);

    const getir1 = (await svc.kvkkVarsayilanGetir("tr")) as {
      acikRiza: { yayinda: { id: string; versiyonNo: number } | null };
    };
    expect(getir1.acikRiza.yayinda?.id).toBe(v1.id);

    const v2 = await svc.kvkkVarsayilanYayinla({ tur: "acik_riza", icerik: "Platform açık rıza v2", dilKodu: "tr" }, user, null);
    expect(v2.versiyonNo).toBe(2);

    const eski = await admin.randevuKvkkMetin.findUniqueOrThrow({ where: { id: v1.id } });
    expect(eski.yayinda).toBe(false);
    expect(eski.icerik).toBe("Platform açık rıza v1"); // insert-only — değişmedi

    const bypassLog = await admin.auditLog.findFirst({
      where: { tenantId: null, action: "randevu.kvkk_varsayilan.yayinla", resourceId: v2.id },
    });
    expect(bypassLog).not.toBeNull();
    expect(bypassLog?.isRlsBypass).toBe(true);

    // Firma kendi açık rıza metnini hiç yayınlamadı → platform varsayılanı fallback ile döner.
    const firmaGetir = (await icinde(() => svc.kvkkGetir(user, "tr"))) as {
      acikRiza: { yayinda: { id: string; kaynak: string } | null };
    };
    expect(firmaGetir.acikRiza.yayinda?.id).toBe(v2.id);
    expect(firmaGetir.acikRiza.yayinda?.kaynak).toBe("platform");
  });
});
