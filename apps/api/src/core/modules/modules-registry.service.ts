import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { anyMatch } from "@kodbox/capability";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../../common/audit.service";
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

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Bootstrap adımı: kayıtlı her manifesti `module` tablosuna upsert eder.
   * Artık kayıtlı olmayan modülleri `aktif = false` olarak işaretler.
   */
  async onModuleInit(): Promise<void> {
    const now = new Date();
    const registeredIds = registeredModules.map((m) => m.id);

    this.validateManifests();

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

    // Modülü zaten açık olan firmalara, manifest'e sonradan eklenen temel
    // yetkileri geriye dönük yay. Hata boot'u düşürmesin (yetki ekleme
    // kritik-yol değil; uygulamanın ayağa kalkması önceliklidir).
    try {
      await this.reconcileEntitlements();
    } catch (err) {
      this.logger.error("Entitlement reconcile başarısız (boot devam ediyor):", err);
    }
  }

  /**
   * Manifest doğrulaması (MODULE-STANDARD §1.18) — fail-fast, boot'ta.
   *
   * Hub kuralı manifest'te ihlal edilirse hata YALNIZ kullanıcı sidebar'da o
   * modüle tıkladığında ortaya çıkardı (sessiz, geç patlayan sınıf — §1.13'teki
   * tire/alt-çizgi hatasıyla aynı tuzak). Bunu boot'ta yakalarız.
   */
  private validateManifests(): void {
    for (const m of registeredModules) {
      const { tip, anaSayfa, sayfalar } = m.sidebar;

      if (tip === "grup" && !anaSayfa) {
        throw new Error(
          `Modül "${m.id}": sidebar.tip="grup" ama sidebar.anaSayfa tanımlı değil. ` +
            `Grup modüllerin ana sayfası (hub) zorunludur (MODULE-STANDARD §1.18).`,
        );
      }

      if (anaSayfa && sayfalar.some((s) => s.yol === anaSayfa)) {
        throw new Error(
          `Modül "${m.id}": sidebar.anaSayfa ("${anaSayfa}") aynı zamanda sayfalar[] ` +
            `içinde de listelenmiş. Hub sidebar'da grup başlığının kendisidir; alt ` +
            `satır olarak tekrarlanamaz (MODULE-STANDARD §1.18).`,
        );
      }
    }
  }

  /**
   * Entitlement reconcile — manifest'e sonradan eklenen TEMEL (base) capability'leri,
   * o modülü zaten açık olan firmalara geriye dönük ekler (SCHEMA.md §2.5 kapsama).
   *
   * Kurallar:
   *   - "Firma modüle sahip" = entitlement'ında ilk segmenti modül id'sine eşit
   *     en az bir key var (enumerate `qr.urun.olustur` VEYA wildcard `qr.*`).
   *   - Yalnız TEMEL capability eklenir; iç-özellik kapılı olanlar (icOzellik
   *     pattern'ini eşleyen, örn. `qr.garson_cagri.yonet`) ASLA eklenmez —
   *     bunlar süper admin'in bilinçli iç-özellik toggle'ına bağlı kalır.
   *   - Zaten kapsanan (wildcard veya birebir) eklenmez → idempotent.
   *   - tenant_module.durum === 'silindi' olan firma-modül çifti atlanır.
   *
   * Yalnız EKLER; hiçbir şey silmez, grant'a dokunmaz. Global tablolar (RLS yok)
   * → prisma.admin (SCHEMA.md §2.1).
   */
  private async reconcileEntitlements(): Promise<void> {
    if (registeredModules.length === 0) return;

    const [tumEntitlements, tumTenantModules] = await Promise.all([
      this.prisma.admin.entitlement.findMany({
        select: { tenantId: true, capabilityKey: true },
      }),
      this.prisma.admin.tenantModule.findMany({
        select: { tenantId: true, moduleId: true, durum: true },
      }),
    ]);

    // tenantId → capabilityKey[]
    const byTenant = new Map<string, string[]>();
    for (const e of tumEntitlements) {
      const arr = byTenant.get(e.tenantId);
      if (arr) arr.push(e.capabilityKey);
      else byTenant.set(e.tenantId, [e.capabilityKey]);
    }

    // `${tenantId}:${moduleId}` → purge edilmiş (silindi) çiftler
    const purged = new Set<string>();
    for (const tm of tumTenantModules) {
      if (tm.durum === "silindi") purged.add(`${tm.tenantId}:${tm.moduleId}`);
    }

    const eklenecek: Array<{ tenantId: string; capabilityKey: string }> = [];
    const etkilenenFirmalar = new Map<string, string[]>();

    for (const M of registeredModules) {
      // Temel capability = iç-özellik kapılı OLMAYAN capability'ler
      const baseCaps = M.capabilities.filter((c) => !anyMatch(M.icOzellikler, c));
      if (baseCaps.length === 0) continue;

      for (const [tenantId, keys] of byTenant) {
        const modulSahip = keys.some((k) => k.split(".")[0] === M.id);
        if (!modulSahip) continue;
        if (purged.has(`${tenantId}:${M.id}`)) continue;

        const missing = baseCaps.filter((c) => !anyMatch(keys, c));
        for (const c of missing) {
          eklenecek.push({ tenantId, capabilityKey: c });
          const caps = etkilenenFirmalar.get(tenantId);
          if (caps) caps.push(c);
          else etkilenenFirmalar.set(tenantId, [c]);
        }
      }
    }

    if (eklenecek.length === 0) {
      this.logger.log("Entitlement reconcile: eklenecek yeni yetki yok.");
      return;
    }

    await this.prisma.admin.entitlement.createMany({
      data: eklenecek.map((e) => ({ ...e, createdBy: null })),
      skipDuplicates: true, // @@unique([tenantId, capabilityKey])
    });

    // Firma başına tek audit satırı (sistem aktörü — boot reconcile)
    for (const [tenantId, caps] of etkilenenFirmalar) {
      await this.audit.log({
        action: "core.firma.entitlement_reconcile",
        resourceType: "entitlement",
        resourceId: tenantId,
        newValue: { eklenenCapabilityKeys: caps },
        actorUserId: null,
        tenantId: null,
        isRlsBypass: true,
      });
    }

    this.logger.log(
      `Entitlement reconcile: ${etkilenenFirmalar.size} firmaya ` +
        `${eklenecek.length} yeni temel yetki eklendi.`,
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

  /**
   * Platform görünümü: tek bir modülün `module` tablosu satırını manifest
   * bilgisiyle birleştirir (modül detay ekranı). Bulunamazsa null.
   */
  async getModulById(id: string): Promise<ModuleListItem | null> {
    const dbMod = await this.prisma.admin.module.findUnique({ where: { id } });
    if (!dbMod) return null;

    const manifest = registeredModules.find((m) => m.id === id) ?? null;

    return {
      id: dbMod.id,
      ad: dbMod.ad,
      aktif: dbMod.aktif,
      createdAt: dbMod.createdAt,
      updatedAt: dbMod.updatedAt,
      manifest,
    };
  }
}
