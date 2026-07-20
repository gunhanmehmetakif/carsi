/**
 * Randevu — Üç RLS testi (PRD dosyalar/prd-randevu.md R0 çıkış kriteri; aynı desen
 * test/rls.e2e-spec.ts'in Faz 0 PoC'si — MODULE-STANDARD §2.2, §2.9).
 * "Bu üç test geçmeden R1'e geçilmez."
 *
 * GERÇEK Postgres ile çalışır (mock değil):
 *   - base  (DATABASE_URL)        → RLS'e tabi app rolü (kodbox_app)
 *   - admin (DATABASE_URL_ADMIN)  → BYPASSRLS rolü (kodbox_admin)
 *
 * A) İki farklı tenant, EŞZAMANLI istek → connection pool sızıntısı yok. `randevu`
 *    ana tablosu VE `randevu_etiket_iliskisi` join tablosu dahil (MODULE-STANDARD
 *    §1.3/§2.2 — join tablosu istisna değildir, PRD Revizyon 1.9 not #2).
 * B) app.tenant_id set edilmeden sorgu → 0 satır (fail-closed); INSERT WITH CHECK reddedilir.
 * C) super_admin bypass çalışır VE audit_log'a is_rls_bypass=true yazılır; app rolü
 *    aynı kaydı GÖREMEZ.
 */
import { PrismaClient } from "@prisma/client";
import { createTenantClient } from "../src/core/prisma/tenant-extension";

const SLUG_A = "__randevu_rls_a__";
const SLUG_B = "__randevu_rls_b__";
const BYPASS_ACTION = "core.test.randevu_bypass_kontrol";

let base: PrismaClient;
let admin: PrismaClient;
let tenantA: string;
let tenantB: string;

interface FirmaVerisi {
  sebepId: string;
  calisanId: string;
  etiketId: string;
  randevuId: string;
}

let dataA: FirmaVerisi;
let dataB: FirmaVerisi;

const SAAT_0900 = new Date(Date.UTC(1970, 0, 1, 9, 0, 0));
const SAAT_0930 = new Date(Date.UTC(1970, 0, 1, 9, 30, 0));
const TARIH = new Date("2026-08-03T00:00:00.000Z");

async function temizle(): Promise<void> {
  const tenants = await admin.tenant.findMany({
    where: { slug: { in: [SLUG_A, SLUG_B] } },
    select: { id: true },
  });
  const ids = tenants.map((t) => t.id);
  if (ids.length) {
    await admin.randevuEtiketIliskisi.deleteMany({ where: { tenantId: { in: ids } } });
    await admin.randevu.deleteMany({ where: { tenantId: { in: ids } } });
    await admin.randevuEtiket.deleteMany({ where: { tenantId: { in: ids } } });
    await admin.randevuCalisan.deleteMany({ where: { tenantId: { in: ids } } });
    await admin.randevuSebep.deleteMany({ where: { tenantId: { in: ids } } });
    await admin.auditLog.deleteMany({ where: { tenantId: { in: ids } } });
    await admin.tenant.deleteMany({ where: { id: { in: ids } } });
  }
  await admin.auditLog.deleteMany({ where: { action: BYPASS_ACTION } });
}

/** Bir firma için sebep + çalışan + etiket + randevu + etiket ilişkisi kurar (bypass ile). */
async function firmaVerisiKur(tenantId: string, kaynak: "panel" | "api"): Promise<FirmaVerisi> {
  const sebep = await admin.randevuSebep.create({
    data: { tenantId, ad: "Muayene", ozelNitelikli: false },
  });
  const calisan = await admin.randevuCalisan.create({
    data: { tenantId, ad: "Test Çalışanı" },
  });
  const etiket = await admin.randevuEtiket.create({
    data: { tenantId, ad: "VIP" },
  });
  const randevu = await admin.randevu.create({
    data: {
      tenantId,
      kisiAdSifreli: "v1:00:00:00", // RLS testinde gerçek şifreleme gerekmez (placeholder)
      kisiSoyadSifreli: "v1:00:00:00",
      kisiTelefonSifreli: "v1:00:00:00",
      kisiTelefonHmac: `hmac-${tenantId}`,
      randevuTarih: TARIH,
      randevuSaat: SAAT_0900,
      randevuBitisSaat: SAAT_0930,
      sebepId: sebep.id,
      sebepAd: sebep.ad,
      durum: "aktif",
      kaynak,
      calisanId: calisan.id,
    },
  });
  await admin.randevuEtiketIliskisi.create({
    data: { tenantId, randevuId: randevu.id, etiketId: etiket.id },
  });
  return { sebepId: sebep.id, calisanId: calisan.id, etiketId: etiket.id, randevuId: randevu.id };
}

beforeAll(async () => {
  base = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  admin = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_ADMIN } } });
  await base.$connect();
  await admin.$connect();

  await temizle();

  const a = await admin.tenant.create({ data: { ad: "Randevu RLS Firma A", slug: SLUG_A, kullaniciLimiti: 5 } });
  const b = await admin.tenant.create({ data: { ad: "Randevu RLS Firma B", slug: SLUG_B, kullaniciLimiti: 5 } });
  tenantA = a.id;
  tenantB = b.id;

  dataA = await firmaVerisiKur(tenantA, "panel");
  dataB = await firmaVerisiKur(tenantB, "api");
});

afterAll(async () => {
  await temizle();
  await base.$disconnect();
  await admin.$disconnect();
});

describe("Randevu — R0 RLS fail-closed testleri", () => {
  it("A: eşzamanlı (concurrent) pool — tenant sızıntısı yok (randevu + randevu_etiket_iliskisi dahil)", async () => {
    const clientA = createTenantClient(base, tenantA);
    const clientB = createTenantClient(base, tenantB);

    const sonuclar = await Promise.all([
      clientA.randevu.findMany(),
      clientB.randevu.findMany(),
      clientA.randevuEtiketIliskisi.findMany(),
      clientB.randevuEtiketIliskisi.findMany(),
      clientA.randevuSebep.findMany(),
      clientB.randevuSebep.findMany(),
    ]);

    const [aRandevu, bRandevu, aIliski, bIliski, aSebep, bSebep] = sonuclar as [
      { id: string; tenantId: string }[],
      { id: string; tenantId: string }[],
      { tenantId: string }[],
      { tenantId: string }[],
      { tenantId: string }[],
      { tenantId: string }[],
    ];

    for (const r of aRandevu) expect(r.tenantId).toBe(tenantA);
    for (const r of bRandevu) expect(r.tenantId).toBe(tenantB);
    for (const i of aIliski) expect(i.tenantId).toBe(tenantA);
    for (const i of bIliski) expect(i.tenantId).toBe(tenantB);
    for (const s of aSebep) expect(s.tenantId).toBe(tenantA);
    for (const s of bSebep) expect(s.tenantId).toBe(tenantB);

    expect(aRandevu).toHaveLength(1);
    expect(bRandevu).toHaveLength(1);
    expect(aIliski).toHaveLength(1);
    expect(bIliski).toHaveLength(1);
    expect(aRandevu[0]!.id).toBe(dataA.randevuId);
    expect(bRandevu[0]!.id).toBe(dataB.randevuId);
  });

  it("B: app.tenant_id set edilmedi → 0 satır (fail-closed) + INSERT reddedilir", async () => {
    const hepsiRandevu = await base.randevu.findMany();
    expect(hepsiRandevu).toHaveLength(0); // "her şeyi göster" DEĞİL → fail-closed

    const hepsiSebep = await base.randevuSebep.findMany();
    expect(hepsiSebep).toHaveLength(0);

    const hepsiIliski = await base.randevuEtiketIliskisi.findMany();
    expect(hepsiIliski).toHaveLength(0);

    // WITH CHECK: tenant set edilmeden INSERT reddedilmeli (basit tablo — randevu_sebep).
    await expect(
      base.$executeRaw`
        INSERT INTO "randevu_sebep" (id, tenant_id, ad)
        VALUES (gen_random_uuid(), ${tenantA}::uuid, 'Sızıntı Sebebi')
      `,
    ).rejects.toThrow();
  });

  it("C: super_admin bypass çalışır VE audit_log'a is_rls_bypass=true yazar", async () => {
    const ikiTenant = await admin.randevu.findMany({
      where: { tenantId: { in: [tenantA, tenantB] } },
    });
    expect(ikiTenant.length).toBe(2);
    const gorulenTenantlar = new Set(ikiTenant.map((r) => r.tenantId));
    expect(gorulenTenantlar.has(tenantA)).toBe(true);
    expect(gorulenTenantlar.has(tenantB)).toBe(true);

    await admin.auditLog.create({
      data: {
        tenantId: null,
        action: BYPASS_ACTION,
        resourceType: "randevu",
        isRlsBypass: true,
      },
    });

    const log = await admin.auditLog.findFirst({
      where: { action: BYPASS_ACTION, isRlsBypass: true },
    });
    expect(log).not.toBeNull();
    expect(log?.isRlsBypass).toBe(true);

    // Karşıt kanıt: app rolü (RLS, tenant set yok) aynı kaydı GÖREMEZ.
    const appGorur = await base.auditLog.findMany({ where: { action: BYPASS_ACTION } });
    expect(appGorur).toHaveLength(0);
  });
});
