import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { Prisma } from "@prisma/client";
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

    await this.validateManifests();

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
   * Manifest doğrulaması — fail-fast, boot'ta. İki tür kural zorlanır:
   *   1. Hub/sidebar kuralı (MODULE-STANDARD §1.18).
   *   2. hassasAlanlar ↔ şema sözleşmesi (SECURITY.md §13).
   *
   * Ortak felsefe: manifest'te sorunsuz görünen ama yalnızca KULLANIMDA (geç,
   * sessizce) patlayan hataları boot'a çekmek — §1.13'teki tire/alt-çizgi tuzağının
   * aynısı. `hassasAlanlar` uzun süre ölü bir alandı; artık ilan edilen her hassas
   * kolon fiziksel şemaya ve isim konvansiyonuna karşı doğrulanır. Bir modül
   * "telefon şifreli" der ama kolonu yanlış adlandırır/hiç oluşturmazsa, bunu
   * prod'da bir PII sızıntısıyla değil, boot'ta bir hatayla öğreniriz.
   */
  private async validateManifests(): Promise<void> {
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

    this.validateHassasAlanKonvansiyonu();
    await this.validateHassasAlanSemasi();
  }

  /**
   * Ucuz, DB'siz kontroller: isim konvansiyonu (`*_sifreli` / `*_hmac`) ve
   * `tablo`'nun modülün kendi `tablolar[]`'inde ilan edilmiş olması
   * (kopyala-yapıştır tablo adı hatasını yakalar).
   */
  private validateHassasAlanKonvansiyonu(): void {
    for (const m of registeredModules) {
      for (const alan of m.hassasAlanlar) {
        if (!m.tablolar.includes(alan.tablo)) {
          throw new Error(
            `Modül "${m.id}": hassasAlan tablosu "${alan.tablo}" modülün tablolar[] ` +
              `listesinde yok. Şifreli alan, modülün sahip olduğu bir tabloda olmalı.`,
          );
        }
        if (!alan.kolonSifreli.endsWith("_sifreli")) {
          throw new Error(
            `Modül "${m.id}": hassasAlan kolonSifreli "${alan.kolonSifreli}" ` +
              `"_sifreli" ile bitmeli (SECURITY.md §13 konvansiyonu).`,
          );
        }
        if (alan.kolonHmac && !alan.kolonHmac.endsWith("_hmac")) {
          throw new Error(
            `Modül "${m.id}": hassasAlan kolonHmac "${alan.kolonHmac}" ` +
              `"_hmac" ile bitmeli (SECURITY.md §13 konvansiyonu).`,
          );
        }
      }
    }
  }

  /**
   * Fiziksel şema kontrolü: ilan edilen her şifreli/hmac kolonu gerçekten var mı ve
   * `text` tipinde mi (ciphertext asla tipli/uzunluk-kısıtlı bir kolonda durmamalı).
   * Boot'ta DB'ye erişmek yeni bir risk değil — `onModuleInit` zaten `module.upsert`
   * yapıyor. Tek bir `information_schema` sorgusuyla (N+1 yok) doğrulanır.
   */
  private async validateHassasAlanSemasi(): Promise<void> {
    const beklenen: { modul: string; tablo: string; kolon: string }[] = [];
    for (const m of registeredModules) {
      for (const alan of m.hassasAlanlar) {
        beklenen.push({ modul: m.id, tablo: alan.tablo, kolon: alan.kolonSifreli });
        if (alan.kolonHmac) {
          beklenen.push({ modul: m.id, tablo: alan.tablo, kolon: alan.kolonHmac });
        }
      }
    }
    if (beklenen.length === 0) return; // Bugünkü durum: hiçbir modül hassas alan ilan etmiyor.

    const satirlar = await this.prisma.admin.$queryRaw<
      { table_name: string; column_name: string; data_type: string }[]
    >(Prisma.sql`
      SELECT table_name, column_name, data_type
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = ANY(${beklenen.map((b) => b.tablo)})
        AND column_name = ANY(${beklenen.map((b) => b.kolon)})
    `);

    const tipHaritasi = new Map(
      satirlar.map((s) => [`${s.table_name}.${s.column_name}`, s.data_type]),
    );

    for (const b of beklenen) {
      const tip = tipHaritasi.get(`${b.tablo}.${b.kolon}`);
      if (tip === undefined) {
        throw new Error(
          `Modül "${b.modul}": hassasAlan olarak ilan edilen "${b.tablo}.${b.kolon}" ` +
            `kolonu veritabanında YOK. Migration'da bu kolonu oluşturun (SECURITY.md §13).`,
        );
      }
      if (tip !== "text") {
        throw new Error(
          `Modül "${b.modul}": "${b.tablo}.${b.kolon}" tipi "${tip}" — şifreli/hmac ` +
            `kolon "text" olmalı (ciphertext tipli kolona sığmaz).`,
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
