/**
 * DuyuruService — Duyuru CRUD iş mantığı (MODULE-STANDARD §1.3, §1.7).
 *
 * Tenant izolasyonu: prisma.forCurrentTenant() (RLS fail-closed).
 * Audit: her create/update/delete AuditService.log() ile.
 * Realtime: create → RealtimeService.emitToTenant(tenantId, 'duyuru.yeni', ...).
 * Soft delete: deleted_at; hard delete yok (prd.md).
 */
import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../core/prisma/prisma.service";
import { AuditService } from "../../common/audit.service";
import { RealtimeService } from "../../core/realtime/realtime.service";
import { notFound } from "../../common/errors";
import type { CurrentUser } from "../../common/decorators/current-user.decorator";
import type {
  CreateDuyuruDto,
  UpdateDuyuruDto,
  ListeDuyuruQuery,
} from "./dto/duyuru.dto";

@Injectable()
export class DuyuruService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
  ) {}

  // ---------------------------------------------------------------------------
  // Liste
  // ---------------------------------------------------------------------------
  async liste(query: ListeDuyuruQuery, _user: CurrentUser) {
    const { durum, q, page, limit } = query;
    const client = this.prisma.forCurrentTenant();

    const where = {
      deletedAt: null,
      ...(durum ? { durum: durum as "aktif" | "taslak" } : {}),
      ...(q
        ? {
            OR: [
              { baslik: { contains: q, mode: "insensitive" as const } },
              { icerik: { contains: q, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const [toplam, kayitlar] = await Promise.all([
      client.duyuru.count({ where }),
      client.duyuru.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          baslik: true,
          icerik: true,
          durum: true,
          createdAt: true,
          updatedAt: true,
          createdBy: true,
          updatedBy: true,
        },
      }),
    ]);

    return {
      kayitlar,
      meta: {
        page,
        limit,
        total: toplam,
        totalPages: Math.ceil(toplam / limit),
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Tek kayıt (by id)
  // ---------------------------------------------------------------------------
  async bul(id: string, _user: CurrentUser) {
    const client = this.prisma.forCurrentTenant();
    const duyuru = await client.duyuru.findFirst({
      where: { id, deletedAt: null },
    });
    if (!duyuru) throw notFound("Duyuru bulunamadı");
    return duyuru;
  }

  // ---------------------------------------------------------------------------
  // Oluştur
  // ---------------------------------------------------------------------------
  async olustur(dto: CreateDuyuruDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const duyuru = await client.duyuru.create({
      data: {
        tenantId,
        baslik: dto.baslik,
        icerik: dto.icerik ?? null,
        durum: dto.durum ?? "taslak",
        createdBy: user.userId,
        updatedBy: user.userId,
      },
    });

    await this.audit.log({
      action: "duyuru.duyuru.olustur",
      resourceType: "duyuru",
      resourceId: duyuru.id,
      newValue: duyuru,
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    // Realtime: yalnız bu firmanın odasına
    this.realtime.emitToTenant(tenantId, "duyuru.yeni", {
      id: duyuru.id,
      baslik: duyuru.baslik,
      icerik: duyuru.icerik,
      durum: duyuru.durum,
    });

    return duyuru;
  }

  // ---------------------------------------------------------------------------
  // Güncelle
  // ---------------------------------------------------------------------------
  async guncelle(
    id: string,
    dto: UpdateDuyuruDto,
    user: CurrentUser,
    ip: string | null,
  ) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const eskiKayit = await client.duyuru.findFirst({
      where: { id, deletedAt: null },
    });
    if (!eskiKayit) throw notFound("Duyuru bulunamadı");

    const guncellendi = await client.duyuru.update({
      where: { id },
      data: {
        ...(dto.baslik !== undefined ? { baslik: dto.baslik } : {}),
        ...(dto.icerik !== undefined ? { icerik: dto.icerik } : {}),
        ...(dto.durum !== undefined
          ? { durum: dto.durum as "aktif" | "taslak" }
          : {}),
        updatedBy: user.userId,
        updatedAt: new Date(),
      },
    });

    await this.audit.log({
      action: "duyuru.duyuru.duzenle",
      resourceType: "duyuru",
      resourceId: id,
      oldValue: eskiKayit,
      newValue: guncellendi,
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return guncellendi;
  }

  // ---------------------------------------------------------------------------
  // Soft delete
  // ---------------------------------------------------------------------------
  async sil(id: string, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const eskiKayit = await client.duyuru.findFirst({
      where: { id, deletedAt: null },
    });
    if (!eskiKayit) throw notFound("Duyuru bulunamadı");

    await client.duyuru.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        updatedBy: user.userId,
        updatedAt: new Date(),
      },
    });

    await this.audit.log({
      action: "duyuru.duyuru.sil",
      resourceType: "duyuru",
      resourceId: id,
      oldValue: eskiKayit,
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return { silindi: true };
  }
}
