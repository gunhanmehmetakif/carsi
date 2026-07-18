/**
 * FirmalarService — platform_admin firma yaşam döngüsü.
 *
 * Tüm işlemler prisma.admin (BYPASSRLS) ile yapılır; her yazma AuditService.log ile
 * kaydedilir (isRlsBypass: true). Yıkıcı işlemler (sil, purge) AuthService.verifyTotp
 * ile 2FA doğrulaması gerektirir (BACKEND.md §5.7, prd.md §Güvenlik).
 *
 * Kural hiyerarşisi: prd.md > SCHEMA.md > BACKEND.md > BUILD CONTRACT.
 */
import { Injectable, Logger, Optional } from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";

import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../../../common/audit.service";
import { RealtimeService } from "../../realtime/realtime.service";
import { TrashService } from "../../trash/trash.service";
import type { FirmaRef, ModulVeriRef } from "../../trash/trash.service";
import { AuthService } from "../../auth/auth.service";
import { ModulesRegistryService } from "../../modules/modules-registry.service";
import type { ModulAyarAlani } from "../../modules/registered-modules";
import { birlesikAyarSemasi } from "../../modules/registered-modules";
import { FilesService } from "../../files/files.service";
import { CryptoService } from "../../crypto/crypto.service";
import {
  conflict,
  forbidden,
  notFound,
  twoFaRequired,
  validation,
} from "../../../common/errors";
import { YASAKLI_SLUGLAR, SLUG_PATTERN } from "./dto/firmalar.zod";
import type {
  CreateFirmaDto,
  UpdateFirmaDto,
  FirmaSilDto,
  UpdateEntitlementsDto,
  ModulKaldirDto,
  ModulAyarGuncelleDto,
  CreateFirmaKullaniciDto,
  ListeFirmaQueryDto,
  ListeKullaniciQueryDto,
} from "./dto/firmalar.zod";

// ---------------------------------------------------------------------------
// Sabitler
// ---------------------------------------------------------------------------

/** Kurulum (davet) token süresi: 72 saat. */
const KURULUM_TOKEN_TTL_MS = 72 * 60 * 60 * 1000;

/** Firma logosu için izin verilen MIME tipleri (SECURITY.md §9). */
const LOGO_IZINLI_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/svg+xml": "svg",
};

// ---------------------------------------------------------------------------
// Yardımcı tip — iç kullanım
// ---------------------------------------------------------------------------

interface FirmaOzetSatir {
  id: string;
  ad: string;
  slug: string;
  logoUrl: string | null;
  durum: string;
  kullaniciLimiti: number;
  createdAt: Date;
}

// ---------------------------------------------------------------------------
// FirmalarService
// ---------------------------------------------------------------------------

@Injectable()
export class FirmalarService {
  private readonly logger = new Logger(FirmalarService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly trashService: TrashService,
    private readonly authService: AuthService,
    private readonly modulesRegistry: ModulesRegistryService,
    private readonly filesService: FilesService,
    private readonly crypto: CryptoService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  // ========================================================================
  // GET /firmalar — sayfalı liste
  // ========================================================================

  async liste(query: ListeFirmaQueryDto): Promise<{
    items: object[];
    meta: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const { page, limit, q, durum } = query;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = { deletedAt: null };
    if (durum) where.durum = durum;
    if (q) {
      where.OR = [
        { ad: { contains: q, mode: "insensitive" } },
        { slug: { contains: q, mode: "insensitive" } },
      ];
    }

    const [tenants, total] = await Promise.all([
      this.prisma.admin.tenant.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      this.prisma.admin.tenant.count({ where }),
    ]);

    const items = await Promise.all(tenants.map((t) => this.toOzetDto(t)));

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // ========================================================================
  // POST /firmalar — firma oluştur
  // ========================================================================

  async olustur(
    dto: CreateFirmaDto,
    actorId: string,
    ip?: string | null,
  ): Promise<object> {
    // Slug benzersizlik + format kontrolü (servis katmanında da)
    await this.assertSlugGecerli(dto.slug);

    const mevcut = await this.prisma.admin.tenant.findUnique({
      where: { slug: dto.slug },
    });
    if (mevcut) throw conflict("Bu slug zaten kullanılmakta");

    const now = new Date();
    const firma = await this.prisma.admin.tenant.create({
      data: {
        ad: dto.ad,
        slug: dto.slug,
        logoUrl: dto.logoUrl ?? null,
        kullaniciLimiti: dto.kullaniciLimiti,
        durum: "aktif",
        createdAt: now,
        updatedAt: now,
        createdBy: actorId,
        updatedBy: actorId,
      },
    });

    // Firmanın veri şifreleme anahtarını (DEK) hemen üret — SECURITY.md §13.
    // Böylece firmanın ilk PII yazımında bile DEK hazırdır. `tenantDekGarantiEt`
    // idempotenttir: mevcut firmalar için lazy-create güvenlik ağı da aynı yolu kullanır.
    await this.crypto.tenantDekGarantiEt(firma.id);

    await this.auditService.log({
      action: "core.firma.olustur",
      resourceType: "tenant",
      resourceId: firma.id,
      newValue: { ad: firma.ad, slug: firma.slug, kullaniciLimiti: firma.kullaniciLimiti },
      actorUserId: actorId,
      tenantId: null,
      ip,
      isRlsBypass: true,
    });

    this.logger.log(`Firma oluşturuldu: ${firma.id} (${firma.slug})`);
    return this.toDetayDto(firma, [], 0);
  }

  // ========================================================================
  // GET /firmalar/slug-kontrol?slug=
  // ========================================================================

  async slugKontrol(slug: string): Promise<{
    slug: string;
    uygun: boolean;
    sebep?: "alinmis" | "yasakli" | "gecersiz_format";
  }> {
    if (!slug || !SLUG_PATTERN.test(slug)) {
      return { slug, uygun: false, sebep: "gecersiz_format" };
    }
    if (YASAKLI_SLUGLAR.has(slug)) {
      return { slug, uygun: false, sebep: "yasakli" };
    }
    // Silinmiş firmalar dahil benzersizlik (SCHEMA.md §0.1.1: slug TAM unique)
    const mevcut = await this.prisma.admin.tenant.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (mevcut) {
      return { slug, uygun: false, sebep: "alinmis" };
    }
    return { slug, uygun: true };
  }

  // ========================================================================
  // GET /firmalar/:id — detay
  // ========================================================================

  async detay(id: string): Promise<object> {
    const firma = await this.prisma.admin.tenant.findUnique({
      where: { id, deletedAt: null },
      include: {
        tenantModules: {
          select: { moduleId: true, durum: true, removedAt: true },
        },
      },
    });
    if (!firma) throw notFound("Firma bulunamadı");

    const aktifKullaniciSayisi = await this.prisma.admin.user.count({
      where: { tenantId: id, deletedAt: null },
    });

    return this.toDetayDto(firma, firma.tenantModules, aktifKullaniciSayisi);
  }

  // ========================================================================
  // PATCH /firmalar/:id — güncelle (slug immutable)
  // ========================================================================

  async guncelle(
    id: string,
    dto: UpdateFirmaDto,
    actorId: string,
    ip?: string | null,
  ): Promise<object> {
    const firma = await this.prisma.admin.tenant.findUnique({
      where: { id, deletedAt: null },
    });
    if (!firma) throw notFound("Firma bulunamadı");

    const eskiDeger = { ad: firma.ad, logoUrl: firma.logoUrl, kullaniciLimiti: firma.kullaniciLimiti };
    const updateData: Record<string, unknown> = {
      updatedAt: new Date(),
      updatedBy: actorId,
    };
    if (dto.ad !== undefined) updateData.ad = dto.ad;
    if (dto.logoUrl !== undefined) updateData.logoUrl = dto.logoUrl;
    if (dto.kullaniciLimiti !== undefined) updateData.kullaniciLimiti = dto.kullaniciLimiti;

    const guncellendi = await this.prisma.admin.tenant.update({
      where: { id },
      data: updateData,
      include: {
        tenantModules: {
          select: { moduleId: true, durum: true, removedAt: true },
        },
      },
    });

    await this.auditService.log({
      action: "core.firma.guncelle",
      resourceType: "tenant",
      resourceId: id,
      oldValue: eskiDeger,
      newValue: updateData,
      actorUserId: actorId,
      tenantId: null,
      ip,
      isRlsBypass: true,
    });

    const aktifKullaniciSayisi = await this.prisma.admin.user.count({
      where: { tenantId: id, deletedAt: null },
    });

    return this.toDetayDto(guncellendi, guncellendi.tenantModules, aktifKullaniciSayisi);
  }

  // ========================================================================
  // DELETE /firmalar/:id — yıkıcı silme (BACKEND.md §5.7)
  // ========================================================================

  async sil(
    id: string,
    dto: FirmaSilDto,
    actorId: string,
    ip?: string | null,
  ): Promise<void> {
    const firma = await this.prisma.admin.tenant.findUnique({
      where: { id, deletedAt: null },
    });
    if (!firma) throw notFound("Firma bulunamadı");

    // 1. Ad eşleşme kontrolü
    if (dto.onayAdi !== firma.ad) {
      throw validation({ onayAdi: "Firma adı eşleşmiyor. Lütfen firma adını tam olarak giriniz." });
    }

    // 2. İkinci faktör doğrulaması (TOTP / kurtarma kodu / e-posta kodu + şifre)
    const faktorGecerli = await this.authService.dogrulaIkinciFaktor(actorId, dto);
    if (!faktorGecerli) {
      throw twoFaRequired("Geçersiz veya eksik 2FA doğrulaması. TOTP kodu, kurtarma kodu veya e-posta kodu + şifre girin.");
    }

    const now = new Date();

    // 3. Soft-delete
    await this.prisma.admin.tenant.update({
      where: { id },
      data: { deletedAt: now, updatedAt: now, updatedBy: actorId },
    });

    // 4. Çöp kutusuna taşı
    const firmaRef: FirmaRef = { tur: "firma", tenantId: id };
    await this.trashService.moveToTrash({
      tenantId: id,
      tur: "firma",
      resourceRef: firmaRef,
      deletedBy: actorId,
    });

    await this.auditService.log({
      action: "core.firma.sil",
      resourceType: "tenant",
      resourceId: id,
      oldValue: { ad: firma.ad, slug: firma.slug },
      newValue: { deletedAt: now.toISOString() },
      actorUserId: actorId,
      tenantId: null,
      ip,
      isRlsBypass: true,
    });

    this.logger.log(`Firma soft-silindi: ${id} (${firma.slug}) by actor=${actorId}`);
  }

  // ========================================================================
  // GET /firmalar/:id/entitlements
  // ========================================================================

  async getEntitlements(id: string): Promise<{ capabilityKeys: string[] }> {
    await this.assertFirmaVar(id);

    const entitlements = await this.prisma.admin.entitlement.findMany({
      where: { tenantId: id },
      orderBy: { capabilityKey: "asc" },
    });

    return { capabilityKeys: entitlements.map((e) => e.capabilityKey) };
  }

  // ========================================================================
  // PUT /firmalar/:id/entitlements — tam set (replaces existing)
  // ========================================================================

  async setEntitlements(
    id: string,
    dto: UpdateEntitlementsDto,
    actorId: string,
    ip?: string | null,
  ): Promise<{ capabilityKeys: string[] }> {
    await this.assertFirmaVar(id);

    // Manifests'teki geçerli capability'leri topla
    const manifests = this.modulesRegistry.getManifests();
    const gecerliModulIds = new Set(manifests.map((m) => m.id));

    // Her key'in ilk segmentinin bilinen bir modüle ait olduğunu doğrula
    // (manifests boşsa bu kontrol atlanır — Faz 0/1 uyumluluğu)
    if (gecerliModulIds.size > 0) {
      const gecersizKeyler = dto.capabilityKeys.filter((key) => {
        const modulId = key.split(".")[0];
        return !gecerliModulIds.has(modulId!);
      });
      if (gecersizKeyler.length > 0) {
        throw validation({
          capabilityKeys: `Geçersiz modül prefix'leri: ${gecersizKeyler.join(", ")}`,
        });
      }
    }

    // Eski değerleri kaydet (audit)
    const mevcutlar = await this.prisma.admin.entitlement.findMany({
      where: { tenantId: id },
      select: { capabilityKey: true },
    });
    const eskiKeyler = mevcutlar.map((e) => e.capabilityKey);

    // Atomic: sil + oluştur
    await this.prisma.admin.$transaction(async (tx) => {
      await tx.entitlement.deleteMany({ where: { tenantId: id } });
      if (dto.capabilityKeys.length > 0) {
        await tx.entitlement.createMany({
          data: dto.capabilityKeys.map((key) => ({
            tenantId: id,
            capabilityKey: key,
            createdBy: actorId,
          })),
          skipDuplicates: true,
        });
      }
    });

    await this.auditService.log({
      action: "core.firma.entitlement_guncelle",
      resourceType: "entitlement",
      resourceId: id,
      oldValue: { capabilityKeys: eskiKeyler },
      newValue: { capabilityKeys: dto.capabilityKeys },
      actorUserId: actorId,
      tenantId: null,
      ip,
      isRlsBypass: true,
    });

    this.logger.log(
      `Entitlements güncellendi: tenant=${id} count=${dto.capabilityKeys.length}`,
    );

    return { capabilityKeys: dto.capabilityKeys };
  }

  // ========================================================================
  // POST /firmalar/:id/moduller/:mid/kaldir — 3 mod
  // ========================================================================

  async modulKaldir(
    id: string,
    mid: string,
    dto: ModulKaldirDto,
    actorId: string,
    ip?: string | null,
  ): Promise<{ moduleId: string; durum: string; removedAt: string | null }> {
    // Firma varlık kontrolü
    await this.assertFirmaVar(id);

    // Modül varlık kontrolü
    const modul = await this.prisma.admin.module.findUnique({
      where: { id: mid },
    });
    if (!modul) throw notFound(`Modül bulunamadı: ${mid}`);

    // Purge için 2FA doğrulaması
    if (dto.mod === "silindi") {
      const faktorVar =
        !!dto.totpKodu ||
        !!dto.kurtarmaKodu ||
        (!!dto.epostaKodu && !!dto.sifre);
      if (!dto.onayAdi || !faktorVar) {
        throw twoFaRequired(
          "Tam silme için modül adı onayı ve 2FA doğrulaması (TOTP / kurtarma kodu / e-posta kodu + şifre) zorunludur.",
        );
      }
      // Modül adı eşleşme
      if (dto.onayAdi !== modul.ad) {
        throw validation({
          onayAdi: "Modül adı eşleşmiyor. Lütfen modül adını tam olarak giriniz.",
        });
      }
      // İkinci faktör
      const faktorGecerli = await this.authService.dogrulaIkinciFaktor(actorId, dto);
      if (!faktorGecerli) {
        throw twoFaRequired(
          "Geçersiz 2FA doğrulaması. TOTP kodu, kurtarma kodu veya e-posta kodu + şifre girin.",
        );
      }
    }

    const now = new Date();

    // tenant_module upsert (durum güncelle / oluştur)
    const tenantModule = await this.prisma.admin.tenantModule.upsert({
      where: { tenantId_moduleId: { tenantId: id, moduleId: mid } },
      create: {
        tenantId: id,
        moduleId: mid,
        durum: dto.mod as "silindi" | "donduruldu" | "gizli",
        removedAt: now,
        createdAt: now,
        updatedAt: now,
      },
      update: {
        durum: dto.mod as "silindi" | "donduruldu" | "gizli",
        removedAt: now,
        updatedAt: now,
      },
    });

    // Purge: çöp kutusuna taşı
    if (dto.mod === "silindi") {
      const modulRef: ModulVeriRef = {
        tur: "modul_veri",
        tenantId: id,
        tablo: "tenant_module",
        id: tenantModule.id,
      };
      await this.trashService.moveToTrash({
        tenantId: id,
        tur: "modul_veri",
        resourceRef: modulRef,
        deletedBy: actorId,
      });
    }

    await this.auditService.log({
      action: "core.firma.modul_kaldir",
      resourceType: "tenant_module",
      resourceId: tenantModule.id,
      newValue: { moduleId: mid, mod: dto.mod, removedAt: now.toISOString() },
      actorUserId: actorId,
      tenantId: null,
      ip,
      isRlsBypass: true,
    });

    this.logger.log(
      `Modül kaldırıldı: tenant=${id} module=${mid} mod=${dto.mod}`,
    );

    return {
      moduleId: tenantModule.moduleId,
      durum: tenantModule.durum,
      removedAt: tenantModule.removedAt?.toISOString() ?? null,
    };
  }

  // ========================================================================
  // GET /firmalar/:id/moduller/:mid/ayarlar (MODULE-STANDARD "Modül Ayar Şeması")
  // ========================================================================

  async getModulAyarlari(
    id: string,
    mid: string,
  ): Promise<{ semaAlanlari: ModulAyarAlani[]; degerler: Record<string, unknown> }> {
    await this.assertFirmaVar(id);

    const manifest = this.modulesRegistry.getManifests().find((m) => m.id === mid);
    if (!manifest) throw notFound(`Modül bulunamadı: ${mid}`);

    // ayarSemasi + kotaSemasi birleşik (MODULE-STANDARD §1.17) — kota limitleri de
    // AYNI ayar formunda düzenlenir; efektif = min(firma, platform module.ayarlar).
    const semaAlanlari = birlesikAyarSemasi(manifest.ayarSemasi, manifest.kotaSemasi);

    const tenantModule = await this.prisma.admin.tenantModule.findUnique({
      where: { tenantId_moduleId: { tenantId: id, moduleId: mid } },
    });
    const kayitliDegerler =
      (tenantModule?.ayarlar as Record<string, unknown> | null) ?? {};

    const degerler: Record<string, unknown> = {};
    for (const alan of semaAlanlari) {
      degerler[alan.key] = kayitliDegerler[alan.key] ?? alan.varsayilan;
    }

    return { semaAlanlari, degerler };
  }

  // ========================================================================
  // PUT /firmalar/:id/moduller/:mid/ayarlar — semantik doğrulama manifest'ten
  // ========================================================================

  async setModulAyarlari(
    id: string,
    mid: string,
    dto: ModulAyarGuncelleDto,
    actorId: string,
    ip?: string | null,
  ): Promise<{ ayarlar: Record<string, unknown> }> {
    await this.assertFirmaVar(id);

    const manifest = this.modulesRegistry.getManifests().find((m) => m.id === mid);
    if (!manifest) throw notFound(`Modül bulunamadı: ${mid}`);

    const semaAlanlari = birlesikAyarSemasi(manifest.ayarSemasi, manifest.kotaSemasi);
    if (semaAlanlari.length === 0) {
      throw validation({ ayarlar: "Bu modülün firma-bazlı ayarı yok." });
    }
    const semaMap = new Map(semaAlanlari.map((a) => [a.key, a]));

    // Bilinmeyen key reddi + tip/min/max doğrulama (semantik — manifest kaynaklı)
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

    const onceki = await this.prisma.admin.tenantModule.findUnique({
      where: { tenantId_moduleId: { tenantId: id, moduleId: mid } },
    });
    const eskiAyarlar = (onceki?.ayarlar as Record<string, unknown> | null) ?? null;

    const now = new Date();
    const tenantModule = await this.prisma.admin.tenantModule.upsert({
      where: { tenantId_moduleId: { tenantId: id, moduleId: mid } },
      create: {
        tenantId: id,
        moduleId: mid,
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
      action: "core.firma.modul_ayar_guncelle",
      resourceType: "tenant_module",
      resourceId: tenantModule.id,
      oldValue: { ayarlar: eskiAyarlar },
      newValue: { ayarlar: dto.ayarlar },
      actorUserId: actorId,
      tenantId: null,
      ip,
      isRlsBypass: true,
    });

    this.logger.log(`Modül ayarları güncellendi: tenant=${id} module=${mid}`);

    return { ayarlar: (tenantModule.ayarlar as Record<string, unknown> | null) ?? {} };
  }

  // ========================================================================
  // GET /firmalar/:id/kullanicilar
  // ========================================================================

  async getKullanicilar(
    id: string,
    query: ListeKullaniciQueryDto,
  ): Promise<{
    items: object[];
    meta: { page: number; limit: number; total: number; totalPages: number };
  }> {
    await this.assertFirmaVar(id);

    const { page, limit } = query;
    const skip = (page - 1) * limit;

    // Soft-delete edilmiş kullanıcılar listede görünmemeli (deletedAt: null).
    // Tenant tarafı KullanicilarService.listele ile aynı davranış.
    const [kullanicilar, total] = await Promise.all([
      this.prisma.admin.user.findMany({
        where: { tenantId: id, deletedAt: null },
        orderBy: { createdAt: "asc" },
        skip,
        take: limit,
      }),
      this.prisma.admin.user.count({ where: { tenantId: id, deletedAt: null } }),
    ]);

    const items = kullanicilar.map((u) => ({
      id: u.id,
      ad: u.ad,
      eposta: u.eposta,
      rol: u.rol,
      tenantId: u.tenantId,
      ikiFaAktif: u.ikiFaAktif,
      // sifreHash null → kurulum tamamlanmamış (davet linki bekliyor).
      durum: u.sifreHash ? "aktif" : "beklemede",
      sonGirisAt: u.sonGirisAt?.toISOString() ?? null,
      deletedAt: u.deletedAt?.toISOString() ?? null,
      createdAt: u.createdAt.toISOString(),
    }));

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // ========================================================================
  // POST /firmalar/:id/kullanicilar — firma_admin oluştur + davet linki
  // ========================================================================

  async olusturKullanici(
    id: string,
    dto: CreateFirmaKullaniciDto,
    actorId: string,
    ip?: string | null,
  ): Promise<{ kurulumLinki: string; expiresAt: string; kullanici: object }> {
    const firma = await this.prisma.admin.tenant.findUnique({
      where: { id, deletedAt: null },
    });
    if (!firma) throw notFound("Firma bulunamadı");

    // Kullanıcı limiti kontrolü
    const aktifSayi = await this.prisma.admin.user.count({
      where: { tenantId: id, deletedAt: null },
    });
    if (aktifSayi >= firma.kullaniciLimiti) {
      throw forbidden(
        `Kullanıcı limitine ulaşıldı (${firma.kullaniciLimiti}). Limit artırmak için firma ayarlarını güncelleyin.`,
      );
    }

    // E-posta benzersizlik kontrolü (global — SCHEMA.md §1.2 partial unique)
    const mevcutEposta = await this.prisma.admin.user.findFirst({
      where: { eposta: dto.eposta, deletedAt: null },
    });
    if (mevcutEposta) {
      throw conflict("Bu e-posta adresiyle kayıtlı aktif bir kullanıcı zaten mevcut");
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + KURULUM_TOKEN_TTL_MS);

    // Kullanıcı oluştur (şifre yok — kurulum bekliyor)
    const kullanici = await this.prisma.admin.user.create({
      data: {
        tenantId: id,
        ad: dto.ad,
        eposta: dto.eposta,
        rol: "tenant_admin",
        sifreHash: null,
        ikiFaAktif: false,
        createdAt: now,
        updatedAt: now,
        createdBy: actorId,
        updatedBy: actorId,
      },
    });

    // Kurulum token'ı oluştur (ham token döndürülür, DB'de hash'li saklanır)
    const hamToken = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(hamToken).digest("hex");

    await this.prisma.admin.authToken.create({
      data: {
        userId: kullanici.id,
        tip: "kurulum",
        tokenHash,
        expiresAt,
        createdAt: now,
      },
    });

    const webBase = process.env.WEB_BASE_URL ?? "https://my.kodbox.com.tr";
    const kurulumLinki = `${webBase}/kurulum/${hamToken}`;

    await this.auditService.log({
      action: "core.kullanici.olustur",
      resourceType: "user",
      resourceId: kullanici.id,
      newValue: {
        ad: kullanici.ad,
        eposta: kullanici.eposta,
        rol: kullanici.rol,
        tenantId: kullanici.tenantId,
      },
      actorUserId: actorId,
      tenantId: null,
      ip,
      isRlsBypass: true,
    });

    this.logger.log(
      `Firma kullanıcısı oluşturuldu: userId=${kullanici.id} tenant=${id}`,
    );

    return {
      kurulumLinki,
      expiresAt: expiresAt.toISOString(),
      kullanici: {
        id: kullanici.id,
        ad: kullanici.ad,
        eposta: kullanici.eposta,
        rol: kullanici.rol,
        tenantId: kullanici.tenantId,
        ikiFaAktif: kullanici.ikiFaAktif,
        createdAt: kullanici.createdAt.toISOString(),
      },
    };
  }

  // ========================================================================
  // DELETE /firmalar/:id/kullanicilar/:userId — firma kullanıcısı soft-delete
  // Platform_admin bağlamı (admin client / BYPASSRLS). Tenant tarafındaki
  // KullanicilarService.sil ile aynı davranış: soft-delete + oturum iptali +
  // canlı soket düşürme + audit (isRlsBypass: true).
  // ========================================================================

  async silKullanici(
    id: string,
    userId: string,
    actorId: string,
    ip?: string | null,
  ): Promise<void> {
    await this.assertFirmaVar(id);

    // Kullanıcı bu firmaya mı ait? (RLS yok — tenantId'yi elle kısıtla)
    const kullanici = await this.prisma.admin.user.findFirst({
      where: { id: userId, tenantId: id, deletedAt: null },
    });
    if (!kullanici) throw notFound("Kullanıcı bulunamadı");

    // Güvenlik: aktör kendi hesabını bu yolla silemez (platform_admin'in
    // tenantId'si null olduğundan normalde eşleşmez; yine de açıkça engelle).
    if (userId === actorId) {
      throw forbidden("Kendi hesabınızı bu işlemle silemezsiniz");
    }

    await this.prisma.admin.user.update({
      where: { id: userId },
      data: {
        deletedAt: new Date(),
        updatedBy: actorId,
        updatedAt: new Date(),
      },
    });

    // GÜVENLİK: silinen kullanıcının tüm oturumlarını hemen iptal et; aksi halde
    // access token TTL boyunca (≤15dk) geçerli kalır ve refresh ile süresiz
    // uzayabilir. Refresh tokenları DB'de revoke et, sonra canlı soket(ler)ini
    // düşür (KullanicilarService.sil ile aynı desen).
    await this.prisma.admin.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    this.realtime?.revokeSession(userId);

    await this.auditService.log({
      action: "core.kullanici.sil",
      resourceType: "user",
      resourceId: userId,
      oldValue: { ad: kullanici.ad, eposta: kullanici.eposta },
      actorUserId: actorId,
      tenantId: id,
      ip,
      isRlsBypass: true,
    });

    this.logger.log(
      `Firma kullanıcısı silindi (platform): userId=${userId} tenant=${id}`,
    );
  }

  // ========================================================================
  // POST /firmalar/:id/kullanicilar/:userId/davet-yenile — kurulum linki yenile
  // Yalnız kurulumunu tamamlamamış (sifreHash null) kullanıcı için: eski
  // kullanılmamış kurulum token'larını iptal eder, yeni 72 saatlik link üretir.
  // ========================================================================

  async davetYenileKullanici(
    id: string,
    userId: string,
    actorId: string,
    ip?: string | null,
  ): Promise<{ kurulumLinki: string; expiresAt: string }> {
    await this.assertFirmaVar(id);

    const kullanici = await this.prisma.admin.user.findFirst({
      where: { id: userId, tenantId: id, deletedAt: null },
    });
    if (!kullanici) throw notFound("Kullanıcı bulunamadı");

    // Kurulumu tamamlamış kullanıcının davet linkine ihtiyacı yok — sessizce
    // yeni link üretmek yerine reddet (yanlışlıkla aktif hesabı sıfırlamayı önle).
    if (kullanici.sifreHash) {
      throw conflict(
        "Kullanıcı kurulumunu zaten tamamlamış; davet linki yenilenemez.",
      );
    }

    // Eski (henüz kullanılmamış) kurulum token'larını iptal et → önceki link ölür.
    await this.prisma.admin.authToken.deleteMany({
      where: { userId, tip: "kurulum", usedAt: null },
    });

    const now = new Date();
    const expiresAt = new Date(now.getTime() + KURULUM_TOKEN_TTL_MS);
    const hamToken = randomBytes(32).toString("hex");
    const tokenHash = createHash("sha256").update(hamToken).digest("hex");

    await this.prisma.admin.authToken.create({
      data: {
        userId,
        tip: "kurulum",
        tokenHash,
        expiresAt,
        createdAt: now,
      },
    });

    await this.auditService.log({
      action: "core.kullanici.davet_yenile",
      resourceType: "user",
      resourceId: userId,
      actorUserId: actorId,
      tenantId: id,
      ip,
      isRlsBypass: true,
    });

    const webBase = process.env.WEB_BASE_URL ?? "https://my.kodbox.com.tr";
    this.logger.log(
      `Davet linki yenilendi (platform): userId=${userId} tenant=${id}`,
    );

    return {
      kurulumLinki: `${webBase}/kurulum/${hamToken}`,
      expiresAt: expiresAt.toISOString(),
    };
  }

  // ========================================================================
  // POST /firmalar/:id/logo — firma logosu yükle (R2 public, prd.md Dosya Depolama)
  // ========================================================================

  async logoYukle(
    id: string,
    file: Express.Multer.File | undefined,
    actorId: string,
    ip?: string | null,
  ): Promise<{ logoUrl: string }> {
    const firma = await this.prisma.admin.tenant.findUnique({
      where: { id, deletedAt: null },
    });
    if (!firma) throw notFound("Firma bulunamadı");

    if (!file || !file.buffer || file.buffer.length === 0) {
      throw validation({ logo: "Logo dosyası gerekli" });
    }

    const uzanti = LOGO_IZINLI_MIME[file.mimetype];
    if (!uzanti) {
      throw validation({
        logo: "Yalnızca PNG, JPEG, WEBP veya SVG formatları desteklenir",
      });
    }

    const eskiLogoUrl = firma.logoUrl;
    const key = `logo-${Date.now()}.${uzanti}`;
    const logoUrl = await this.filesService.uploadPublic(
      id,
      key,
      file.buffer,
      file.mimetype,
    );

    await this.prisma.admin.tenant.update({
      where: { id },
      data: { logoUrl, updatedAt: new Date(), updatedBy: actorId },
    });

    await this.auditService.log({
      action: "core.firma.logo_guncelle",
      resourceType: "tenant",
      resourceId: id,
      oldValue: { logoUrl: eskiLogoUrl },
      newValue: { logoUrl },
      actorUserId: actorId,
      tenantId: null,
      ip,
      isRlsBypass: true,
    });

    this.logger.log(`Firma logosu güncellendi: tenant=${id}`);

    return { logoUrl };
  }

  // ========================================================================
  // Özel yardımcı metodlar
  // ========================================================================

  /** Firma var mı kontrol eder; yoksa 404 fırlatır. */
  private async assertFirmaVar(id: string): Promise<void> {
    const var_ = await this.prisma.admin.tenant.findUnique({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!var_) throw notFound("Firma bulunamadı");
  }

  /** Slug format + yasaklı liste kontrolü (servis katmanında). */
  private assertSlugGecerli(slug: string): void {
    if (!SLUG_PATTERN.test(slug)) {
      throw validation({ slug: "Slug yalnızca küçük harf, rakam ve tire içerebilir" });
    }
    if (YASAKLI_SLUGLAR.has(slug)) {
      throw validation({ slug: "Bu slug kullanılamaz (yasaklı sistem adı)" });
    }
  }

  /** Firma + aktif kullanıcı sayısı + modül sayısını birleştirerek FirmaOzetDto döndürür. */
  private async toOzetDto(firma: FirmaOzetSatir): Promise<object> {
    const [aktifKullaniciSayisi, entitlementlar] = await Promise.all([
      this.prisma.admin.user.count({
        where: { tenantId: firma.id, deletedAt: null },
      }),
      this.prisma.admin.entitlement.findMany({
        where: { tenantId: firma.id },
        select: { capabilityKey: true },
      }),
    ]);

    // Distinct modül ID'leri (capability_key'in ilk segmentinden türetilir)
    const modulIdleri = new Set(
      entitlementlar
        .map((e) => e.capabilityKey.split(".")[0])
        .filter(Boolean) as string[],
    );

    return {
      id: firma.id,
      ad: firma.ad,
      slug: firma.slug,
      logoUrl: firma.logoUrl,
      durum: firma.durum,
      kullaniciLimiti: firma.kullaniciLimiti,
      aktifKullaniciSayisi,
      modulSayisi: modulIdleri.size,
      createdAt: firma.createdAt.toISOString(),
    };
  }

  /** Detay DTO — özet + moduller listesi. */
  private toDetayDto(
    firma: FirmaOzetSatir,
    moduller: Array<{ moduleId: string; durum: string; removedAt: Date | null }>,
    aktifKullaniciSayisi: number,
  ): object {
    // Distinct modül ID'leri burada tenant_module'dan türetilir (detay görünümü)
    const modulSayisi = moduller.filter((m) => m.durum === "aktif").length;

    return {
      id: firma.id,
      ad: firma.ad,
      slug: firma.slug,
      logoUrl: firma.logoUrl,
      durum: firma.durum,
      kullaniciLimiti: firma.kullaniciLimiti,
      aktifKullaniciSayisi,
      modulSayisi,
      createdAt: firma.createdAt.toISOString(),
      moduller: moduller.map((m) => ({
        moduleId: m.moduleId,
        durum: m.durum,
        removedAt: m.removedAt?.toISOString() ?? null,
      })),
    };
  }
}
