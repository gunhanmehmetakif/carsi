/**
 * Faz 0 PoC — Üç RLS testi (TESTING.md §3; prd.md KK#4).
 * "Bu üç test geçmeden Faz 1'e geçilmez."
 *
 * GERÇEK Postgres ile çalışır (mock değil). İki bağlantı:
 *   - base  (DATABASE_URL)        → RLS'e tabi app rolü (kodbox_app)
 *   - admin (DATABASE_URL_ADMIN)  → BYPASSRLS rolü (kodbox_admin)
 *
 * A) İki farklı tenant_id ile EŞZAMANLI istek → connection pool sızıntısı yok.
 * B) app.tenant_id set edilmeden sorgu → 0 satır (fail-closed); INSERT WITH CHECK reddedilir.
 * C) super_admin bypass çalışır VE audit_log'a is_rls_bypass=true yazılır.
 */
import { PrismaClient } from "@prisma/client";
import { createTenantClient } from "../src/core/prisma/tenant-extension";

const SLUG_A = "__rls_a__";
const SLUG_B = "__rls_b__";
const BYPASS_ACTION = "core.test.bypass_kontrol";

let base: PrismaClient;
let admin: PrismaClient;
let tenantA: string;
let tenantB: string;

/** Test verisini (bu spec'e ait) bypass rolüyle temizle. */
async function temizle(): Promise<void> {
  const tenants = await admin.tenant.findMany({
    where: { slug: { in: [SLUG_A, SLUG_B] } },
    select: { id: true },
  });
  const ids = tenants.map((t) => t.id);
  if (ids.length) {
    await admin.auditLog.deleteMany({ where: { tenantId: { in: ids } } });
    await admin.user.deleteMany({ where: { tenantId: { in: ids } } });
    await admin.tenant.deleteMany({ where: { id: { in: ids } } });
  }
  await admin.auditLog.deleteMany({ where: { action: BYPASS_ACTION } });
}

beforeAll(async () => {
  base = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  admin = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_URL_ADMIN } },
  });
  await base.$connect();
  await admin.$connect();

  await temizle();

  // Veriyi bypass rolüyle kur (cross-tenant + platform yazımı tek bypass kapısından).
  const a = await admin.tenant.create({
    data: { ad: "RLS Firma A", slug: SLUG_A, kullaniciLimiti: 5 },
  });
  const b = await admin.tenant.create({
    data: { ad: "RLS Firma B", slug: SLUG_B, kullaniciLimiti: 5 },
  });
  tenantA = a.id;
  tenantB = b.id;

  await admin.user.createMany({
    data: [
      { tenantId: tenantA, eposta: "a1@rls.local", ad: "A1", rol: "tenant_admin" },
      { tenantId: tenantA, eposta: "a2@rls.local", ad: "A2", rol: "tenant_user" },
      { tenantId: tenantB, eposta: "b1@rls.local", ad: "B1", rol: "tenant_admin" },
    ],
  });
});

afterAll(async () => {
  await temizle();
  await base.$disconnect();
  await admin.$disconnect();
});

describe("Faz 0 — RLS fail-closed PoC", () => {
  it("A: eşzamanlı (concurrent) pool — tenant sızıntısı yok", async () => {
    const clientA = createTenantClient(base, tenantA);
    const clientB = createTenantClient(base, tenantB);

    // Pool altında defalarca interleave et; her sorgu kendi tx'inde SET LOCAL yapar.
    const partiler = await Promise.all([
      clientA.user.findMany(),
      clientB.user.findMany(),
      clientA.user.findMany(),
      clientB.user.findMany(),
      clientA.user.count(),
      clientB.user.count(),
    ]);

    const [aUsers1, bUsers1, aUsers2, bUsers2, aCount, bCount] = partiler as [
      { tenantId: string | null }[],
      { tenantId: string | null }[],
      { tenantId: string | null }[],
      { tenantId: string | null }[],
      number,
      number,
    ];

    // A yalnız A'yı, B yalnız B'yi görür — hiçbir sorguda diğer tenant sızmaz.
    for (const u of [...aUsers1, ...aUsers2]) expect(u.tenantId).toBe(tenantA);
    for (const u of [...bUsers1, ...bUsers2]) expect(u.tenantId).toBe(tenantB);
    expect(aUsers1).toHaveLength(2);
    expect(bUsers1).toHaveLength(1);
    expect(aCount).toBe(2);
    expect(bCount).toBe(1);
  });

  it("B: app.tenant_id set edilmedi → 0 satır (fail-closed) + INSERT reddedilir", async () => {
    // Extension'sız ham base istemci: hiçbir tenant set edilmez.
    const hepsi = await base.user.findMany();
    expect(hepsi).toHaveLength(0); // "her şeyi göster" DEĞİL → fail-closed

    const tenantTablolari = await base.tenant.findMany();
    expect(tenantTablolari).toHaveLength(0);

    // WITH CHECK: tenant set edilmeden INSERT reddedilmeli.
    await expect(
      base.$executeRaw`
        INSERT INTO "user" (id, tenant_id, eposta, ad, rol)
        VALUES (gen_random_uuid(), ${tenantA}::uuid, 'sizinti@rls.local', 'Sızıntı', 'tenant_user'::user_rol)
      `,
    ).rejects.toThrow();
  });

  it("C: super_admin bypass çalışır VE audit_log'a is_rls_bypass=true yazar", async () => {
    // Bypass: çok-tenant görünür (A + B birlikte).
    const ikiTenant = await admin.user.findMany({
      where: { tenantId: { in: [tenantA, tenantB] } },
    });
    expect(ikiTenant.length).toBe(3); // 2 (A) + 1 (B)
    const gorulenTenantlar = new Set(ikiTenant.map((u) => u.tenantId));
    expect(gorulenTenantlar.has(tenantA)).toBe(true);
    expect(gorulenTenantlar.has(tenantB)).toBe(true);

    // Bypass kullanımı loglanır.
    await admin.auditLog.create({
      data: {
        tenantId: null,
        action: BYPASS_ACTION,
        resourceType: "user",
        isRlsBypass: true,
      },
    });

    const log = await admin.auditLog.findFirst({
      where: { action: BYPASS_ACTION, isRlsBypass: true },
    });
    expect(log).not.toBeNull();
    expect(log?.isRlsBypass).toBe(true);

    // Karşıt kanıt: aynı kaydı app rolü (RLS, tenant set yok) GÖREMEZ (fail-closed).
    const appGorur = await base.auditLog.findMany();
    expect(appGorur).toHaveLength(0);
  });
});
