/**
 * backfill-tenant-dek — mevcut firmalara DEK üretir (SECURITY.md §13).
 *
 *   pnpm --filter @kodbox/api exec ts-node -P tsconfig.json src/cli/backfill-tenant-dek.ts
 *
 * Kripto altyapısı eklenmeden ÖNCE var olan firmaların DEK'i yoktur. `CryptoService`
 * ilk PII kullanımında zaten lazy-create yapar (yani bu script şart değil), ama:
 *   - deterministik/gözlemlenebilir olması (kaç firma işlendi görünür),
 *   - DEK'in "ilk PII yazımı" gibi kritik bir anda değil, sakin bir bakım anında
 *     üretilmesi
 * için açık bir backfill tercih edilir.
 *
 * Gerçek `CryptoService` kullanılır (envelope mantığı TEKRARLANMAZ) — standalone
 * Nest context ile. Idempotent: DEK'i olan firma atlanır (upsert). Silinmiş
 * (deletedAt) firmalar dahil edilmez — onların DEK'i crypto-shred edilmiştir.
 */
import { config as loadEnv } from "dotenv";
loadEnv();

import { NestFactory } from "@nestjs/core";
import { Logger } from "@nestjs/common";

import { AppModule } from "../app.module";
import { CryptoService } from "../core/crypto/crypto.service";
import { PrismaService } from "../core/prisma/prisma.service";

async function main(): Promise<void> {
  const logger = new Logger("backfill-tenant-dek");

  // Sadece servisleri ayağa kaldır (HTTP dinleme yok). AppModule boot'unda
  // EnvKekProvider da yüklenir → KODBOX_KEK_V1 yoksa burada da fail-fast.
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ["error", "warn", "log"],
  });

  try {
    const prisma = app.get(PrismaService);
    const crypto = app.get(CryptoService);

    const firmalar = await prisma.admin.tenant.findMany({
      where: { deletedAt: null },
      select: { id: true, slug: true },
    });

    logger.log(`${firmalar.length} aktif firma bulundu; DEK garanti ediliyor...`);

    let uretildi = 0;
    for (const firma of firmalar) {
      const oncekiVar = await prisma.admin.tenantDek.findUnique({
        where: { tenantId: firma.id },
        select: { id: true },
      });

      await crypto.tenantDekGarantiEt(firma.id);

      if (!oncekiVar) {
        uretildi++;
        logger.log(`  + DEK üretildi: ${firma.slug} (${firma.id})`);
      }
    }

    logger.log(
      `Bitti — ${firmalar.length} firma tarandı, ${uretildi} yeni DEK üretildi, ` +
        `${firmalar.length - uretildi} firmada zaten vardı.`,
    );
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error("backfill-tenant-dek hatası:", err);
  process.exit(1);
});
