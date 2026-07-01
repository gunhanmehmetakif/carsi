/**
 * create-admin — ilk platform_admin bootstrap CLI (BACKEND.md §4).
 *
 *   pnpm --filter @kodbox/api create-admin --email=ben@kodbox.com.tr --ad="Mehmet Akif"
 *
 * - `user` (rol=platform_admin, tenant_id=NULL, sifre_hash=NULL) oluşturur.
 * - Tek kullanımlık KURULUM token'ı üretir; kurulum LİNKİNİ stdout'a yazar.
 * - Şifre ASLA env'de/seed'de durmaz — sen linke gidip kendin belirlersin.
 * - Idempotent: e-posta zaten varsa "zaten var" der (ikinci admin kazası yok).
 *
 * platform_admin satırı tenant_id=NULL olduğundan standart RLS ile erişilemez;
 * bu yüzden bootstrap, denetimli bypass rolü (DATABASE_URL_ADMIN) ile çalışır
 * ve audit_log'a is_rls_bypass=true yazar (SCHEMA.md §1.2).
 */
import { config as loadEnv } from "dotenv";
loadEnv();

import { randomBytes, createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const KURULUM_TTL_SAAT = 72;
const PANEL_HOST = process.env.PANEL_HOST ?? "my.kodbox.com.tr";

function parseArgs(argv: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const arg of argv) {
    const m = arg.match(/^--([^=]+)=(.*)$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const email = args.email?.trim().toLowerCase();
  const ad = args.ad?.trim();

  if (!email || !ad) {
    console.error(
      'Kullanım: create-admin --email=ben@kodbox.com.tr --ad="Mehmet Akif"',
    );
    process.exit(1);
  }

  const adminUrl = process.env.DATABASE_URL_ADMIN ?? process.env.DATABASE_URL;
  const prisma = new PrismaClient({ datasources: { db: { url: adminUrl } } });

  try {
    const mevcut = await prisma.user.findFirst({
      where: { eposta: email, deletedAt: null },
    });
    if (mevcut) {
      console.log(`ℹ Bu e-posta zaten kayıtlı (${email}). Yeni admin oluşturulmadı.`);
      if (mevcut.rol !== "platform_admin") {
        console.log(`  (Not: mevcut kayıt rolü '${mevcut.rol}'.)`);
      }
      return;
    }

    const user = await prisma.user.create({
      data: {
        tenantId: null,
        eposta: email,
        ad,
        rol: "platform_admin",
        sifreHash: null, // kurulum linkiyle belirlenecek
      },
    });

    const rawToken = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + KURULUM_TTL_SAAT * 3600 * 1000);
    await prisma.authToken.create({
      data: {
        userId: user.id,
        tip: "kurulum",
        tokenHash: sha256(rawToken),
        expiresAt,
      },
    });

    await prisma.auditLog.create({
      data: {
        tenantId: null,
        actorUserId: user.id,
        action: "core.platform_admin.olustur",
        resourceType: "user",
        resourceId: user.id,
        isRlsBypass: true,
      },
    });

    const link = `https://${PANEL_HOST}/kurulum/${rawToken}`;
    console.log("\n✓ platform_admin oluşturuldu (şifre henüz YOK).");
    console.log(`  E-posta : ${email}`);
    console.log(`  Kurulum : ${link}`);
    console.log(`  Geçerlilik: ${KURULUM_TTL_SAAT} saat (${expiresAt.toISOString()})`);
    console.log("\n  → Bu linke giderek kendi şifreni belirle. Link tek kullanımlıktır.\n");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("create-admin hata:", err);
  process.exit(1);
});
