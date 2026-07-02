/**
 * KullanicilarService — tenant_admin'in çalışan yönetimi (BACKEND.md §5.5 Tenant).
 *
 * Kapsam: GET/POST /kullanicilar, GET/PATCH/DELETE /kullanicilar/:id,
 *         GET/PUT /kullanicilar/:id/grants.
 *
 * RLS: forCurrentTenant() — firma izolasyonu (SCHEMA.md §0.2).
 * Kullanıcı limiti: aktif (deletedAt = null) kullanıcı sayısı < tenant.kullaniciLimiti.
 * Grant sınırı: SADECE firmanın entitlement'ı kapsamındaki capability'ler.
 * Auth token: admin client (auth_token tablosunda tenant_id yok).
 */
import { Injectable, Optional } from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { anyMatch } from "@kodbox/capability";

import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../../../common/audit.service";
import { RealtimeService } from "../../realtime/realtime.service";
import {
  conflict,
  forbidden,
  notFound,
  validation,
} from "../../../common/errors";
import type { CurrentUser } from "../../../common/decorators/current-user.decorator";

/* ------------------------------------------------------------------ */
/* Yerel tip tanımları (shared-types API'ye dep değil; şekil aynı)     */
/* ------------------------------------------------------------------ */

export interface KullaniciOzetDto {
  id: string;
  ad: string;
  eposta: string;
  rol: string;
  tenantId: string | null;
  ikiFaAktif: boolean;
  sonGirisAt: string | null;
  deletedAt: string | null;
  createdAt: string;
}

export interface DavetLinkiResponseDto {
  /** my.kodbox.com.tr/kurulum/<raw_token> */
  kurulumLinki: string;
  /** ISO datetime — 72 saat geçerlilik */
  expiresAt: string;
}

export interface KullaniciGrantsResponseDto {
  capabilityKeys: string[];
}

/** GET /kullanicilar/firma-entitlements — firmanın ham entitlement listesi. */
export interface KullaniciFirmaEntitlementsResponseDto {
  capabilityKeys: string[];
}

/* ------------------------------------------------------------------ */
/* Yardımcı: Prisma User → KullaniciOzetDto                            */
/* ------------------------------------------------------------------ */

function mapUser(u: {
  id: string;
  ad: string;
  eposta: string;
  rol: string;
  tenantId: string | null;
  ikiFaAktif: boolean;
  sonGirisAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
}): KullaniciOzetDto {
  return {
    id: u.id,
    ad: u.ad,
    eposta: u.eposta,
    rol: u.rol,
    tenantId: u.tenantId,
    ikiFaAktif: u.ikiFaAktif,
    sonGirisAt: u.sonGirisAt?.toISOString() ?? null,
    deletedAt: u.deletedAt?.toISOString() ?? null,
    createdAt: u.createdAt.toISOString(),
  };
}

/* ------------------------------------------------------------------ */
/* Servis                                                               */
/* ------------------------------------------------------------------ */

@Injectable()
export class KullanicilarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  /* ---------------------------------------------------------------- */
  /* GET /kullanicilar                                                  */
  /* ---------------------------------------------------------------- */

  async listele(user: CurrentUser): Promise<KullaniciOzetDto[]> {
    const db = this.prisma.forCurrentTenant();
    const users = await db.user.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: "asc" },
    });
    return users.map(mapUser);
  }

  /* ---------------------------------------------------------------- */
  /* POST /kullanicilar                                                 */
  /* ---------------------------------------------------------------- */

  async olustur(
    user: CurrentUser,
    dto: { ad: string; eposta: string },
    ip: string | null,
  ): Promise<DavetLinkiResponseDto> {
    const tenantId = user.tenantId!;
    const db = this.prisma.forCurrentTenant();

    /* 1. Kullanıcı limiti kontrolü */
    const aktifSayisi = await db.user.count({ where: { deletedAt: null } });
    // Firma limitini admin client ile oku (tenant tablosu RLS'i özel)
    const tenant = await this.prisma.admin.tenant.findFirst({
      where: { id: tenantId },
      select: { kullaniciLimiti: true },
    });
    if (!tenant) throw notFound("Firma bulunamadı");

    if (aktifSayisi >= tenant.kullaniciLimiti) {
      throw validation(
        {
          genel: `Kullanıcı limitine ulaşıldı (limit: ${tenant.kullaniciLimiti})`,
        },
        "Kullanıcı limitine ulaşıldı",
      );
    }

    /* 2. Global e-posta benzersizlik kontrolü (partial unique WHERE deleted_at IS NULL) */
    const epostaKucuk = dto.eposta.toLowerCase().trim();
    const mevcut = await this.prisma.admin.user.findFirst({
      where: { eposta: epostaKucuk, deletedAt: null },
      select: { id: true },
    });
    if (mevcut) throw conflict("Bu e-posta adresi zaten kullanılıyor");

    /* 3. Kullanıcı oluştur (forCurrentTenant → RLS WITH CHECK tenant_id eşleşmeli) */
    const yeniKullanici = await db.user.create({
      data: {
        tenantId,
        eposta: epostaKucuk,
        ad: dto.ad.trim(),
        rol: "tenant_user",
        sifreHash: null,
        createdBy: user.userId,
        updatedBy: user.userId,
      },
    });

    /* 4. Kurulum token'ı — 72 saat geçerli, DB'de hash'li (prd.md Davet linki) */
    const rawToken = randomBytes(32).toString("hex"); // 64 karakter
    const tokenHash = createHash("sha256").update(rawToken).digest("hex");
    const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);

    // auth_token tablosunda tenant_id yok → admin client
    await this.prisma.admin.authToken.create({
      data: {
        userId: yeniKullanici.id,
        tip: "kurulum",
        tokenHash,
        expiresAt,
      },
    });

    /* 5. Audit */
    await this.audit.log({
      action: "core.kullanici.olustur",
      resourceType: "kullanici",
      resourceId: yeniKullanici.id,
      newValue: {
        ad: yeniKullanici.ad,
        eposta: yeniKullanici.eposta,
        rol: yeniKullanici.rol,
      },
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    const appUrl =
      process.env.APP_URL ?? "https://my.kodbox.com.tr";
    return {
      kurulumLinki: `${appUrl}/kurulum/${rawToken}`,
      expiresAt: expiresAt.toISOString(),
    };
  }

  /* ---------------------------------------------------------------- */
  /* GET /kullanicilar/firma-entitlements                               */
  /* ---------------------------------------------------------------- */

  /**
   * tenant_admin'in KENDİ firmasının ham entitlement (capability_key) listesini
   * döner. Grant atama ekranı, kullanıcıya verilebilecek yetki kümesini bu
   * listeye göre sınırlar (SCHEMA.md §2.4 — grant YALNIZ entitlement kapsamında
   * anlamlıdır). forCurrentTenant() ile firma izolasyonu sağlanır.
   */
  async firmaEntitlements(
    _user: CurrentUser,
  ): Promise<KullaniciFirmaEntitlementsResponseDto> {
    const db = this.prisma.forCurrentTenant();
    const entitlements = await db.entitlement.findMany({
      select: { capabilityKey: true },
    });
    return { capabilityKeys: entitlements.map((e) => e.capabilityKey) };
  }

  /* ---------------------------------------------------------------- */
  /* GET /kullanicilar/:id                                              */
  /* ---------------------------------------------------------------- */

  async getir(
    _user: CurrentUser,
    id: string,
  ): Promise<KullaniciOzetDto> {
    const db = this.prisma.forCurrentTenant();
    const kullanici = await db.user.findFirst({
      where: { id, deletedAt: null },
    });
    if (!kullanici) throw notFound("Kullanıcı bulunamadı");
    return mapUser(kullanici);
  }

  /* ---------------------------------------------------------------- */
  /* PATCH /kullanicilar/:id                                            */
  /* ---------------------------------------------------------------- */

  async guncelle(
    user: CurrentUser,
    id: string,
    dto: { ad?: string },
    ip: string | null,
  ): Promise<KullaniciOzetDto> {
    const tenantId = user.tenantId!;
    const db = this.prisma.forCurrentTenant();

    const kullanici = await db.user.findFirst({
      where: { id, deletedAt: null },
    });
    if (!kullanici) throw notFound("Kullanıcı bulunamadı");

    const guncellendi = await db.user.update({
      where: { id },
      data: {
        ...(dto.ad !== undefined ? { ad: dto.ad.trim() } : {}),
        updatedBy: user.userId,
        updatedAt: new Date(),
      },
    });

    await this.audit.log({
      action: "core.kullanici.guncelle",
      resourceType: "kullanici",
      resourceId: id,
      oldValue: { ad: kullanici.ad },
      newValue: { ad: guncellendi.ad },
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return mapUser(guncellendi);
  }

  /* ---------------------------------------------------------------- */
  /* DELETE /kullanicilar/:id — soft delete (deleted_at = now())        */
  /* ---------------------------------------------------------------- */

  async sil(
    user: CurrentUser,
    id: string,
    ip: string | null,
  ): Promise<void> {
    const tenantId = user.tenantId!;
    const db = this.prisma.forCurrentTenant();

    const kullanici = await db.user.findFirst({
      where: { id, deletedAt: null },
    });
    if (!kullanici) throw notFound("Kullanıcı bulunamadı");

    // Tenant admin kendi hesabını bu yolla silemez
    if (id === user.userId) {
      throw forbidden("Kendi hesabınızı bu işlemle silemezsiniz");
    }

    await db.user.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        updatedBy: user.userId,
        updatedAt: new Date(),
      },
    });

    // GÜVENLİK: silinen kullanıcının tüm oturumlarını hemen iptal et. Aksi halde
    // elindeki access token TTL boyunca (≤15dk) geçerli kalır VE refresh token'ı
    // döndüğü için sonsuza dek oturumda kalabilir. Refresh tokenları DB'de revoke
    // et; auth_token tenant'sız → admin client. Sonra canlı soket(ler)ini düşür
    // (çok-instance için Redis pub-sub) ki açık sekme anında /giris'e atılsın.
    await this.prisma.admin.session.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    this.realtime?.revokeSession(id);

    await this.audit.log({
      action: "core.kullanici.sil",
      resourceType: "kullanici",
      resourceId: id,
      oldValue: { ad: kullanici.ad, eposta: kullanici.eposta },
      actorUserId: user.userId,
      tenantId,
      ip,
    });
  }

  /* ---------------------------------------------------------------- */
  /* GET /kullanicilar/:id/grants                                       */
  /* ---------------------------------------------------------------- */

  async getirGrants(
    _user: CurrentUser,
    id: string,
  ): Promise<KullaniciGrantsResponseDto> {
    const db = this.prisma.forCurrentTenant();

    // Kullanıcının bu tenanta ait olup olmadığını doğrula
    const kullanici = await db.user.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!kullanici) throw notFound("Kullanıcı bulunamadı");

    const grants = await db.grant.findMany({
      where: { userId: id },
      select: { capabilityKey: true },
    });

    return { capabilityKeys: grants.map((g) => g.capabilityKey) };
  }

  /* ---------------------------------------------------------------- */
  /* PUT /kullanicilar/:id/grants — grant set'ini atomik yeniden yaz   */
  /* ---------------------------------------------------------------- */

  async guncelleGrants(
    user: CurrentUser,
    id: string,
    dto: { capabilityKeys: string[] },
    ip: string | null,
  ): Promise<KullaniciGrantsResponseDto> {
    const tenantId = user.tenantId!;
    const db = this.prisma.forCurrentTenant();

    /* 1. Kullanıcı varlık kontrolü */
    const kullanici = await db.user.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!kullanici) throw notFound("Kullanıcı bulunamadı");

    /* 2. Firmanın entitlement'larını çek */
    const entitlements = await db.entitlement.findMany({
      select: { capabilityKey: true },
    });
    const entitlementKeys = entitlements.map((e) => e.capabilityKey);

    /* 3. Her istenen capability entitlement kapsamında mı? (SCHEMA.md §2.5) */
    if (dto.capabilityKeys.length > 0) {
      const kapsamDisi = dto.capabilityKeys.filter(
        (ck) => !anyMatch(entitlementKeys, ck),
      );
      if (kapsamDisi.length > 0) {
        throw forbidden(
          `Aşağıdaki yetkiler firmanın entitlement kapsamı dışındadır: ${kapsamDisi.join(", ")}`,
        );
      }
    }

    /* 4. Audit için mevcut grant'ları oku */
    const eskiGrants = await db.grant.findMany({
      where: { userId: id },
      select: { capabilityKey: true },
    });
    const eskiKeys = eskiGrants.map((g) => g.capabilityKey);

    /* 5. Atomik: mevcut grant'ları sil, yenilerini oluştur
     * base.$transaction ile SET LOCAL + ORM işlemleri aynı transaction'da.
     * RLS USING/WITH CHECK: tenant_id = app.tenant_id (her iki operasyon için). */
    await this.prisma.base.$transaction(async (tx) => {
      // Tenant RLS bağlamını transaction kapsamında set et
      await tx.$executeRaw(
        Prisma.sql`SELECT set_config('app.tenant_id', ${tenantId}, true)`,
      );

      // Kullanıcının tüm grant'larını sil (RLS: yalnız kendi tenant'ı)
      await tx.grant.deleteMany({ where: { userId: id, tenantId } });

      // Yeni grant'ları oluştur
      if (dto.capabilityKeys.length > 0) {
        await tx.grant.createMany({
          data: dto.capabilityKeys.map((ck) => ({
            tenantId,
            userId: id,
            capabilityKey: ck,
            createdBy: user.userId,
          })),
          skipDuplicates: true,
        });
      }
    });

    /* 6. Audit */
    await this.audit.log({
      action: "core.kullanici.grants.guncelle",
      resourceType: "kullanici",
      resourceId: id,
      oldValue: { capabilityKeys: eskiKeys },
      newValue: { capabilityKeys: dto.capabilityKeys },
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return { capabilityKeys: dto.capabilityKeys };
  }
}
