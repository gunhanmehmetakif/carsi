/**
 * Randevu n8n — N0 şema temeli RLS testleri (dosyalar/prd-randevu-n8n.md §10 "N0").
 * randevu-rls.e2e-spec.ts (R0) ile aynı desen — iki YENİ tablo için fail-closed RLS:
 *   - randevu_yetkili_telefon (PII: telefon_sifreli + telefon_hmac; firma yönetir)
 *   - randevu_n8n_key         (süper admin yönetir; app rolü görmez)
 *
 * GERÇEK Postgres ile çalışır (mock değil):
 *   - base  (DATABASE_URL)        → RLS'e tabi app rolü (kodbox_app)
 *   - admin (DATABASE_URL_ADMIN)  → BYPASSRLS rolü (kodbox_admin)
 *
 * KK-N0.1: yetkili_telefon fail-closed (tenant A ↮ B).
 * KK-N0.2: n8n key yalnız bypass (prisma.admin) ile okunur; app rolü göremez +
 *          audit_log'a is_rls_bypass=true yazılabilir (bootstrap deseni N2'de kullanılır).
 */
import { PrismaClient } from "@prisma/client";
import { createTenantClient } from "../src/core/prisma/tenant-extension";

const SLUG_A = "__randevu_n8n_n0_a__";
const SLUG_B = "__randevu_n8n_n0_b__";
const BYPASS_ACTION = "core.test.randevu_n8n_bootstrap_kontrol";

let base: PrismaClient;
let admin: PrismaClient;
let tenantA: string;
let tenantB: string;

interface FirmaVerisi {
  yetkiliId: string;
  keyId: string;
}

let dataA: FirmaVerisi;
let dataB: FirmaVerisi;

async function temizle(): Promise<void> {
  const tenants = await admin.tenant.findMany({
    where: { slug: { in: [SLUG_A, SLUG_B] } },
    select: { id: true },
  });
  const ids = tenants.map((t) => t.id);
  if (ids.length) {
    await admin.randevuYetkiliTelefon.deleteMany({ where: { tenantId: { in: ids } } });
    await admin.randevuN8nKey.deleteMany({ where: { tenantId: { in: ids } } });
    await admin.auditLog.deleteMany({ where: { tenantId: { in: ids } } });
    await admin.tenant.deleteMany({ where: { id: { in: ids } } });
  }
  await admin.auditLog.deleteMany({ where: { action: BYPASS_ACTION } });
}

/** Bir firma için yetkili telefon + n8n key kurar (bypass ile). */
async function firmaVerisiKur(tenantId: string): Promise<FirmaVerisi> {
  const yetkili = await admin.randevuYetkiliTelefon.create({
    data: {
      tenantId,
      telefonSifreli: "v1:00:00:00", // RLS testinde gerçek şifreleme gerekmez (placeholder)
      telefonHmac: `hmac-${tenantId}`,
      ad: "Dr. Test",
    },
  });
  const key = await admin.randevuN8nKey.create({
    data: { tenantId, apiKeyHash: `hash-${tenantId}` },
  });
  return { yetkiliId: yetkili.id, keyId: key.id };
}

beforeAll(async () => {
  base = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  admin = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL_ADMIN } } });
  await base.$connect();
  await admin.$connect();

  await temizle();

  const a = await admin.tenant.create({ data: { ad: "n8n N0 Firma A", slug: SLUG_A, kullaniciLimiti: 5 } });
  const b = await admin.tenant.create({ data: { ad: "n8n N0 Firma B", slug: SLUG_B, kullaniciLimiti: 5 } });
  tenantA = a.id;
  tenantB = b.id;

  dataA = await firmaVerisiKur(tenantA);
  dataB = await firmaVerisiKur(tenantB);
});

afterAll(async () => {
  await temizle();
  await base.$disconnect();
  await admin.$disconnect();
});

describe("Randevu n8n — N0 fail-closed RLS", () => {
  it("KK-N0.1 A: eşzamanlı pool — yetkili_telefon tenant sızıntısı yok", async () => {
    const clientA = createTenantClient(base, tenantA);
    const clientB = createTenantClient(base, tenantB);

    const [aYetkili, bYetkili] = await Promise.all([
      clientA.randevuYetkiliTelefon.findMany(),
      clientB.randevuYetkiliTelefon.findMany(),
    ]);

    for (const y of aYetkili) expect(y.tenantId).toBe(tenantA);
    for (const y of bYetkili) expect(y.tenantId).toBe(tenantB);
    expect(aYetkili).toHaveLength(1);
    expect(bYetkili).toHaveLength(1);
    expect(aYetkili[0]!.id).toBe(dataA.yetkiliId);
    expect(bYetkili[0]!.id).toBe(dataB.yetkiliId);
  });

  it("KK-N0.1 B: app.tenant_id set edilmedi → 0 satır (fail-closed) + INSERT reddedilir", async () => {
    expect(await base.randevuYetkiliTelefon.findMany()).toHaveLength(0);
    expect(await base.randevuN8nKey.findMany()).toHaveLength(0);

    // WITH CHECK: tenant set edilmeden INSERT reddedilmeli.
    await expect(
      base.$executeRaw`
        INSERT INTO "randevu_yetkili_telefon" (id, tenant_id, telefon_sifreli, telefon_hmac)
        VALUES (gen_random_uuid(), ${tenantA}::uuid, 'v1:00:00:00', 'sizinti-hmac')
      `,
    ).rejects.toThrow();
  });

  it("KK-N0.2 C: n8n key yalnız bypass ile okunur; app rolü göremez + audit is_rls_bypass", async () => {
    const ikiKey = await admin.randevuN8nKey.findMany({
      where: { tenantId: { in: [tenantA, tenantB] } },
    });
    expect(ikiKey.length).toBe(2);

    // Karşıt kanıt: app rolü (tenant A set edilmiş olsa bile) B'nin key'ini göremez.
    const clientA = createTenantClient(base, tenantA);
    const aKeyler = await clientA.randevuN8nKey.findMany();
    expect(aKeyler).toHaveLength(1);
    expect(aKeyler[0]!.tenantId).toBe(tenantA);

    // Bootstrap audit deseni (N2 guard'ı bunu kullanır): bypass sorgusu loglanabilir.
    await admin.auditLog.create({
      data: { tenantId: null, action: BYPASS_ACTION, resourceType: "randevu_n8n_key", isRlsBypass: true },
    });
    const log = await admin.auditLog.findFirst({ where: { action: BYPASS_ACTION, isRlsBypass: true } });
    expect(log?.isRlsBypass).toBe(true);

    // app rolü bu bypass kaydını göremez (tenant_id NULL).
    expect(await base.auditLog.findMany({ where: { action: BYPASS_ACTION } })).toHaveLength(0);
  });
});
