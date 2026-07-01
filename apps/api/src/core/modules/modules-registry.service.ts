import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { type ModuleManifest, registeredModules } from "./registered-modules";

/**
 * Platform görünümü için `module` tablosu satırını manifest bilgisiyle birleştirir.
 */
export interface ModuleListItem {
  /** Manifest id (örn. "qr", "duyuru"). */
  id: string;
  /** Görünen ad (manifest'teki veya DB'deki). */
  ad: string;
  /** Kodda kayıtlı mı? (false → eski, kaldırılmış modül kaydı). */
  aktif: boolean;
  createdAt: Date;
  updatedAt: Date;
  /** Kod içinde kayıtlı manifest (yoksa null — tarihsel DB kaydı). */
  manifest: ModuleManifest | null;
}

/**
 * ModulesRegistryService — manifest toplama + self-registration.
 *
 * BUILD CONTRACT §2:
 *   - `getManifests()`: bellek içi manifest listesini döndürür.
 *   - `listModules()`: platform admini için `module` tablosunu + manifest bilgisini
 *     birleştirir (global tablo → admin client).
 *   - `onModuleInit()`: bootstrap'ta `module` tablosuna upsert (prisma.admin).
 *
 * SCHEMA.md §2.1: `module` tablosu global (RLS yok) → `.admin` ile erişilir.
 */
@Injectable()
export class ModulesRegistryService implements OnModuleInit {
  private readonly logger = new Logger(ModulesRegistryService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Bootstrap adımı: kayıtlı her manifesti `module` tablosuna upsert eder.
   * Artık kayıtlı olmayan modülleri `aktif = false` olarak işaretler.
   */
  async onModuleInit(): Promise<void> {
    const now = new Date();
    const registeredIds = registeredModules.map((m) => m.id);

    if (registeredModules.length === 0) {
      this.logger.log(
        "Kayıtlı modül yok — module tablosu upsert atlandı (Faz 3-4'de modüller eklenecek).",
      );
      return;
    }

    for (const manifest of registeredModules) {
      await this.prisma.admin.module.upsert({
        where: { id: manifest.id },
        create: {
          id: manifest.id,
          ad: manifest.ad,
          aktif: true,
          createdAt: now,
          updatedAt: now,
        },
        update: {
          ad: manifest.ad,
          aktif: true,
          updatedAt: now,
        },
      });
      this.logger.log(`Modül kayıt/güncelle: ${manifest.id} (${manifest.ad})`);
    }

    // Kayıt dışı kalan (kaldırılmış) modülleri pasif işaretle
    await this.prisma.admin.module.updateMany({
      where: {
        id: { notIn: registeredIds },
        aktif: true,
      },
      data: { aktif: false, updatedAt: now },
    });

    this.logger.log(
      `Toplam ${registeredModules.length} modül aktif; eksik kayıtlar pasif işaretlendi.`,
    );
  }

  /**
   * Bellek içi manifest listesini döndürür.
   * Bootstrap sonrası değişmez (uygulama ömrü boyunca sabit).
   */
  getManifests(): ModuleManifest[] {
    return registeredModules;
  }

  /**
   * Platform görünümü: `module` tablosundaki tüm satırları manifest bilgisiyle birleştirir.
   *
   * Hem aktif (kayıtlı) hem de pasif (kaldırılmış/tarihsel) modülleri içerir.
   * Global tablo (RLS yok) — admin client kullanılır (SCHEMA.md §2.1).
   */
  async listModules(): Promise<ModuleListItem[]> {
    const dbModules = await this.prisma.admin.module.findMany({
      orderBy: { id: "asc" },
    });

    const manifestMap = new Map<string, ModuleManifest>(
      registeredModules.map((m) => [m.id, m]),
    );

    return dbModules.map((dbMod) => ({
      id: dbMod.id,
      ad: dbMod.ad,
      aktif: dbMod.aktif,
      createdAt: dbMod.createdAt,
      updatedAt: dbMod.updatedAt,
      manifest: manifestMap.get(dbMod.id) ?? null,
    }));
  }
}
