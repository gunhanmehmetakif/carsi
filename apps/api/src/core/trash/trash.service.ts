import { Injectable, Logger } from "@nestjs/common";
import { Prisma, TrashItem } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../../common/audit.service";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { notFound, conflict } from "../../common/errors";

// ---------------------------------------------------------------------------
// Resource reference tipleri — resourceRef jsonb alanının yapısı
// ---------------------------------------------------------------------------

/** Firma (tenant) silme referansı */
export interface FirmaRef {
  tur: "firma";
  tenantId: string;
}

/**
 * Modül verisi silme referansı.
 * tablo: DB tablo adı; MODUL_TABLOLARI allowlist ile doğrulanır (SQL injection önlemi).
 * id: Silinen kaydın UUID'si (soft-delete geri alınacak / hard-delete edilecek).
 */
export interface ModulVeriRef {
  tur: "modul_veri";
  tenantId: string;
  /** Ham DB tablo adı; MODUL_TABLOLARI allowlist'te olmalı */
  tablo: string;
  /** Silinen kaydın UUID'si */
  id: string;
}

export type TrashResourceRef = FirmaRef | ModulVeriRef;

/**
 * Restore ve hard-purge işlemlerinde desteklenen modül tabloları.
 * Yeni modül eklendiğinde buraya eklenmeli.
 * TrashProcessor da bu set'i kullanır (ortak export).
 */
export const MODUL_TABLOLARI: ReadonlySet<string> = new Set([
  "qr_kategori",
  "qr_urun",
  "qr_masa",
  "qr_garson_cagri",
  "duyuru",
]);

// ---------------------------------------------------------------------------
// TrashService
// ---------------------------------------------------------------------------

/**
 * TrashService — 30 gün çöp kutusu yönetimi (BUILD CONTRACT §2, prd.md §Güvenlik).
 *
 * moveToTrash: Silinen kaynağın referansını trash_item'a yazar (purge_at = +30 gün).
 *   admin (bypass) ile çalışır — çöp kutusu platform genelinde yönetilir.
 *
 * restore: resourceRef'e göre soft-delete'i geri alır veya tenant durumunu aktif yapar.
 *
 * list: Platform admin çöp kutusu listesi (geri yüklenmemiş öğeler).
 *
 * Hard-delete (purge) işlemi TrashProcessor'dadır (BullMQ Worker).
 *
 * @Global TrashModule aracılığıyla her modüle inject edilebilir.
 */
@Injectable()
export class TrashService {
  private readonly logger = new Logger(TrashService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Kaynağı çöp kutusuna taşı.
   *
   * Çağıran, kaynağı soft-delete etmeli (deleted_at / durum güncellemesi) SONRA
   * bu metodu çağırmalıdır. TrashService yalnızca trash_item kaydını oluşturur.
   *
   * @param p.tenantId  Hangi tenant'a ait (firma silmede NULL olabilir — platform olayı)
   * @param p.tur       'firma' veya 'modul_veri'
   * @param p.resourceRef Geri yükleme/purge için referans (FirmaRef | ModulVeriRef)
   * @param p.deletedBy Silme işlemini yapan kullanıcının ID'si
   */
  async moveToTrash(p: {
    tenantId: string | null;
    tur: "firma" | "modul_veri";
    resourceRef: TrashResourceRef;
    deletedBy: string;
  }): Promise<void> {
    const purgeAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // +30 gün

    const item = await this.prisma.admin.trashItem.create({
      data: {
        tenantId: p.tenantId,
        tur: p.tur,
        // TrashResourceRef is a plain object → runtime-safe JSON cast (no circular refs)
        resourceRef: p.resourceRef as unknown as Prisma.InputJsonValue,
        deletedBy: p.deletedBy,
        purgeAt,
      },
    });

    this.logger.log(
      `Çöp kutusuna eklendi: tur=${p.tur} tenant=${p.tenantId ?? "platform"} ` +
        `trashItem=${item.id} purgeAt=${purgeAt.toISOString()}`,
    );

    await this.audit.log({
      action: "core.cop_kutusu.ekle",
      resourceType: p.tur,
      resourceId: item.id,
      newValue: { resourceRef: p.resourceRef, purgeAt: purgeAt.toISOString() },
      actorUserId: p.deletedBy,
      tenantId: p.tenantId,
      isRlsBypass: true,
    });
  }

  /**
   * Çöp kutusundan geri yükle.
   *
   * tur='firma'       → tenant.deleted_at=null, tenant.durum='aktif' yapar.
   * tur='modul_veri'  → ilgili tabloda deleted_at=null yapar (tablo allowlist ile doğrulanır).
   * Her iki durumda da trash_item.restored_at = şimdi set edilir ve audit log yazılır.
   *
   * @param trashItemId Geri yüklenecek trash_item.id
   * @param actor       İşlemi yapan kullanıcı (platform_admin)
   */
  async restore(trashItemId: string, actor: CurrentUser): Promise<void> {
    const item = await this.prisma.admin.trashItem.findUnique({
      where: { id: trashItemId },
    });
    if (!item) throw notFound("Çöp kutusu öğesi bulunamadı");
    if (item.restoredAt) throw conflict("Bu öğe zaten geri yüklendi");

    // resourceRef is stored as Prisma JSON — double-cast via unknown for type safety
    const ref = item.resourceRef as unknown as TrashResourceRef;

    if (item.tur === "firma") {
      const firmaRef = ref as FirmaRef;
      // Soft-delete geri al + durum aktife döndür
      await this.prisma.admin.tenant.update({
        where: { id: firmaRef.tenantId },
        data: {
          deletedAt: null,
          durum: "aktif",
          updatedAt: new Date(),
        },
      });
      this.logger.log(`Firma geri yüklendi: tenant=${firmaRef.tenantId}`);
    } else if (item.tur === "modul_veri") {
      const mdRef = ref as ModulVeriRef;
      // SQL injection önlemi: tablo adı allowlist ile doğrulanır
      if (!MODUL_TABLOLARI.has(mdRef.tablo)) {
        throw new Error(`Bilinmeyen modül tablosu: "${mdRef.tablo}"`);
      }
      // Kaydın soft-delete'ini geri al
      await this.prisma.admin.$executeRawUnsafe(
        `UPDATE "${mdRef.tablo}" SET deleted_at = NULL WHERE id = $1::uuid`,
        mdRef.id,
      );
      this.logger.log(`Modül verisi geri yüklendi: ${mdRef.tablo}#${mdRef.id}`);
    }

    // restored_at işaretle
    await this.prisma.admin.trashItem.update({
      where: { id: trashItemId },
      data: { restoredAt: new Date() },
    });

    await this.audit.log({
      action: "core.cop_kutusu.geri_yukle",
      resourceType: item.tur,
      resourceId: trashItemId,
      oldValue: { resourceRef: item.resourceRef },
      newValue: { restoredAt: new Date().toISOString() },
      actorUserId: actor.userId,
      tenantId: item.tenantId,
      isRlsBypass: true,
    });
  }

  /**
   * Platform çöp kutusu listesi — geri yüklenmemiş tüm öğeler (platform_admin için).
   * Controller katmanında platform_admin rol kontrolü yapılmalıdır.
   */
  async list(): Promise<TrashItem[]> {
    return this.prisma.admin.trashItem.findMany({
      where: { restoredAt: null },
      orderBy: { deletedAt: "desc" },
    });
  }
}
