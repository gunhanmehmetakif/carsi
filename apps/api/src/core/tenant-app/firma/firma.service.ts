/**
 * FirmaService — tenant_admin firma profil yönetimi (BACKEND.md §5.5).
 *
 * Kapsam: GET/PATCH /firma/profil
 *   - GET: firma adı, slug (immutable), logo, durum, limit, aktif kullanıcı sayısı
 *   - PATCH: ad güncellemesi + logo dosyası yükleme (FilesService.uploadPublic)
 *     Slug: salt-okunur, değiştirilemez (prd.md Firma Slug & QR Kalıcılığı)
 *
 * NOT: tenant tablosu "özel" RLS'e sahip (SCHEMA.md §1.1); tenant kaydı prisma.admin
 * ile okunur/güncellenir (kendi firması için meşru erişim, bypass değil). Audit
 * AuditService.log(tenantId) ile yazılır → tenant bağlamında INSERT (RLS-korumalı).
 */
import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../../../common/audit.service";
import { FilesService } from "../../files/files.service";
import { notFound } from "../../../common/errors";
import type { CurrentUser } from "../../../common/decorators/current-user.decorator";

/* ------------------------------------------------------------------ */
/* Yerel tip tanımları (shared-types API'ye dep değil)                  */
/* ------------------------------------------------------------------ */

export interface FirmaProfilDto {
  id: string;
  ad: string;
  /** Immutable — misafir subdomain'i + QR adres (prd.md) */
  slug: string;
  logoUrl: string | null;
  durum: string; // 'aktif' | 'donduruldu'
  kullaniciLimiti: number;
  /** Aktif (deletedAt = null) kullanıcı sayısı */
  aktifKullaniciSayisi: number;
}

/** Multer dosya nesnesi (yerel tip — @types/multer bağımlılığı yok) */
export interface UploadedLogoFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

/* ------------------------------------------------------------------ */
/* Servis                                                               */
/* ------------------------------------------------------------------ */

@Injectable()
export class FirmaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly filesService: FilesService,
  ) {}

  /* ---------------------------------------------------------------- */
  /* GET /firma/profil                                                  */
  /* ---------------------------------------------------------------- */

  async getProfil(user: CurrentUser): Promise<FirmaProfilDto> {
    const tenantId = user.tenantId!;

    // Tenant tablosu "özel" RLS: admin client ile okunur
    const tenant = await this.prisma.admin.tenant.findFirst({
      where: { id: tenantId, deletedAt: null },
    });
    if (!tenant) throw notFound("Firma bulunamadı");

    // Aktif kullanıcı sayısı (deletedAt = null)
    const aktifKullaniciSayisi = await this.prisma.admin.user.count({
      where: { tenantId, deletedAt: null },
    });

    return {
      id: tenant.id,
      ad: tenant.ad,
      slug: tenant.slug,
      logoUrl: tenant.logoUrl,
      durum: tenant.durum,
      kullaniciLimiti: tenant.kullaniciLimiti,
      aktifKullaniciSayisi,
    };
  }

  /* ---------------------------------------------------------------- */
  /* PATCH /firma/profil                                                */
  /* ---------------------------------------------------------------- */

  async guncelleProfil(
    user: CurrentUser,
    dto: { ad?: string },
    logoFile: UploadedLogoFile | undefined,
    ip: string | null,
  ): Promise<FirmaProfilDto> {
    const tenantId = user.tenantId!;

    const tenant = await this.prisma.admin.tenant.findFirst({
      where: { id: tenantId, deletedAt: null },
    });
    if (!tenant) throw notFound("Firma bulunamadı");

    // En az bir alan güncellenmelidir
    if (!dto.ad && !logoFile) {
      // Güncelleme yoksa mevcut profili döndür
      const aktifKullaniciSayisi = await this.prisma.admin.user.count({
        where: { tenantId, deletedAt: null },
      });
      return {
        id: tenant.id,
        ad: tenant.ad,
        slug: tenant.slug,
        logoUrl: tenant.logoUrl,
        durum: tenant.durum,
        kullaniciLimiti: tenant.kullaniciLimiti,
        aktifKullaniciSayisi,
      };
    }

    /* Logo yükleme (FilesService.uploadPublic) */
    let yeniLogoUrl: string | null = tenant.logoUrl;
    if (logoFile) {
      const now = Date.now();
      // Uzantıyı mimetype'tan çıkar (image/png → png)
      const ext = logoFile.mimetype.split("/")[1]?.replace("jpeg", "jpg") ?? "bin";
      const key = `logo-${now}.${ext}`;
      yeniLogoUrl = await this.filesService.uploadPublic(
        tenantId,
        key,
        logoFile.buffer,
        logoFile.mimetype,
      );
    }

    /* Firma güncelle (admin client — tenant tablosu özel RLS) */
    const eskiDeger = { ad: tenant.ad, logoUrl: tenant.logoUrl };
    const guncellendi = await this.prisma.admin.tenant.update({
      where: { id: tenantId },
      data: {
        ...(dto.ad ? { ad: dto.ad.trim() } : {}),
        ...(yeniLogoUrl !== tenant.logoUrl ? { logoUrl: yeniLogoUrl } : {}),
        updatedBy: user.userId,
        updatedAt: new Date(),
      },
    });

    /* Audit */
    await this.audit.log({
      action: "core.firma.profil.guncelle",
      resourceType: "firma",
      resourceId: tenantId,
      oldValue: eskiDeger,
      newValue: { ad: guncellendi.ad, logoUrl: guncellendi.logoUrl },
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    const aktifKullaniciSayisi = await this.prisma.admin.user.count({
      where: { tenantId, deletedAt: null },
    });

    return {
      id: guncellendi.id,
      ad: guncellendi.ad,
      slug: guncellendi.slug, // slug değişmez (immutable)
      logoUrl: guncellendi.logoUrl,
      durum: guncellendi.durum,
      kullaniciLimiti: guncellendi.kullaniciLimiti,
      aktifKullaniciSayisi,
    };
  }
}
