/**
 * ModulAyarService — platform (ana) modül ayarları & kota (MODULE-STANDARD §1.17
 * "Modül Platform Ayarları & Kota"). `FirmalarService.get/setModulAyarlari`'nin
 * (core/platform/firmalar/firmalar.service.ts, §1.15) platform ikizi: aynı semantik
 * doğrulama deseni, farklı depo (`module.ayarlar` — global, RLS yok).
 *
 * Kota limit değerleri, `platformAyarSemasi` değerleriyle AYNI düz jsonb isim alanında
 * saklanır — manifest `kotaSemasi` her giriş için otomatik olarak tip="sayi" bir ayar
 * alanına dönüştürülür (§1.15 `urunLimiti` deseniyle birebir). Ayrı bir alt-nesne yok.
 */
import { Injectable } from "@nestjs/common";
import type { ModulAyarAlani, ModuleManifest } from "../../modules/registered-modules";
import { birlesikAyarSemasi } from "../../modules/registered-modules";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../../../common/audit.service";
import { ModulesRegistryService } from "../../modules/modules-registry.service";
import { KotaService } from "../../kota/kota.service";
import { notFound, validation } from "../../../common/errors";
import type { ModulPlatformAyarGuncelleDto } from "./dto/moduller.zod";

@Injectable()
export class ModulAyarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly modulesRegistry: ModulesRegistryService,
    private readonly auditService: AuditService,
    private readonly kotaService: KotaService,
  ) {}

  /** Manifest'i id ile bulur; yoksa 404. */
  private manifestBul(modulId: string): ModuleManifest {
    const manifest = this.modulesRegistry.getManifests().find((m) => m.id === modulId);
    if (!manifest) throw notFound(`Modül bulunamadı: ${modulId}`);
    return manifest;
  }

  /** `platformAyarSemasi` + `kotaSemasi`'nı birleştirir (paylaşılan yardımcı — registered-modules.ts). */
  private birlesikSema(manifest: ModuleManifest): ModulAyarAlani[] {
    return birlesikAyarSemasi(manifest.platformAyarSemasi, manifest.kotaSemasi);
  }

  // ========================================================================
  // GET /moduller/:id/ayarlar
  // ========================================================================

  async getAyarlar(modulId: string): Promise<{
    platformAyarSemasi: ModulAyarAlani[];
    kotaSemasi: NonNullable<ModuleManifest["kotaSemasi"]>;
    degerler: Record<string, unknown>;
  }> {
    const manifest = this.manifestBul(modulId);
    const sema = this.birlesikSema(manifest);

    const modul = await this.prisma.admin.module.findUnique({ where: { id: modulId } });
    const kayitliDegerler = (modul?.ayarlar as Record<string, unknown> | null) ?? {};

    const degerler: Record<string, unknown> = {};
    for (const alan of sema) {
      degerler[alan.key] = kayitliDegerler[alan.key] ?? alan.varsayilan;
    }

    return {
      platformAyarSemasi: manifest.platformAyarSemasi ?? [],
      kotaSemasi: manifest.kotaSemasi ?? [],
      degerler,
    };
  }

  // ========================================================================
  // PUT /moduller/:id/ayarlar — semantik doğrulama manifest'ten
  // ========================================================================

  async setAyarlar(
    modulId: string,
    dto: ModulPlatformAyarGuncelleDto,
    actorId: string,
    ip?: string | null,
  ): Promise<{ ayarlar: Record<string, unknown> }> {
    const manifest = this.manifestBul(modulId);
    const sema = this.birlesikSema(manifest);
    if (sema.length === 0) {
      throw validation({ ayarlar: "Bu modülün platform ayarı/kotası yok." });
    }
    const semaMap = new Map(sema.map((a) => [a.key, a]));

    const hatalar: Record<string, string> = {};
    for (const [key, deger] of Object.entries(dto.ayarlar)) {
      const alan = semaMap.get(key);
      if (!alan) {
        hatalar[key] = "Bilinmeyen ayar anahtarı.";
        continue;
      }
      if (deger === null) continue; // null her zaman izinli (örn. "sınırsız")
      if (alan.tip === "sayi") {
        if (typeof deger !== "number" || !Number.isFinite(deger)) {
          hatalar[key] = "Sayı olmalı.";
        } else {
          if (alan.min !== undefined && deger < alan.min) {
            hatalar[key] = `En az ${alan.min} olmalı.`;
          }
          if (alan.max !== undefined && deger > alan.max) {
            hatalar[key] = `En fazla ${alan.max} olmalı.`;
          }
        }
      } else if (alan.tip === "switch") {
        if (typeof deger !== "boolean") hatalar[key] = "Açık/kapalı olmalı.";
      } else if (alan.tip === "metin") {
        if (typeof deger !== "string") hatalar[key] = "Metin olmalı.";
      }
    }
    if (Object.keys(hatalar).length > 0) throw validation(hatalar);

    const onceki = await this.prisma.admin.module.findUnique({ where: { id: modulId } });
    const eskiAyarlar = (onceki?.ayarlar as Record<string, unknown> | null) ?? null;

    const now = new Date();
    const modul = await this.prisma.admin.module.upsert({
      where: { id: modulId },
      create: {
        id: modulId,
        ad: manifest.ad,
        aktif: true,
        ayarlar: dto.ayarlar,
        createdAt: now,
        updatedAt: now,
      },
      update: {
        ayarlar: dto.ayarlar,
        updatedAt: now,
      },
    });

    await this.auditService.log({
      action: "core.modul.platform_ayar_guncelle",
      resourceType: "module",
      resourceId: modulId,
      oldValue: { ayarlar: eskiAyarlar },
      newValue: { ayarlar: dto.ayarlar },
      actorUserId: actorId,
      tenantId: null,
      ip,
      isRlsBypass: true,
    });

    return { ayarlar: (modul.ayarlar as Record<string, unknown> | null) ?? {} };
  }

  // ========================================================================
  // GET /moduller/:id/kota-durum — sistem geneli (tüm firmalar) kota görünümü
  // ========================================================================

  async kotaDurum(modulId: string): Promise<
    Array<{
      key: string;
      ad: string;
      pencere: "aylik" | "yillik" | "toplam";
      platformLimit: number | null;
      kullanim: number;
    }>
  > {
    this.manifestBul(modulId); // 404 fail-fast
    const sonuc = await this.kotaService.kotaDurumPlatform(modulId);
    return sonuc.map((s) => ({
      key: s.tanim.key,
      ad: s.tanim.ad,
      pencere: s.tanim.pencere,
      platformLimit: s.platformLimit,
      kullanim: s.kullanim,
    }));
  }
}
