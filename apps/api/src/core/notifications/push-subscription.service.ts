/**
 * PushSubscriptionService — Web Push abonelik kaydı (SCHEMA.md §3.9, BACKEND.md §5.5).
 *
 * Yalnız abonelik kaydı (upsert) + abonelikten çıkış (soft-delete). Gerçek gönderim
 * mantığı (VAPID + BullMQ 'push' kuyruğu) → bkz. PushQueueService/PushProcessor.
 *
 * `endpoint` alanı partial unique'tir (WHERE deleted_at IS NULL — raw migration
 * 0005_notifications). Prisma şemasında @unique OLARAK işaretlenmez (user.eposta
 * ile aynı desen — partial unique upsert'e uygun değil), bu yüzden find+update/create
 * elle yapılır.
 */
import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import type { CurrentUser } from "../../common/decorators/current-user.decorator";
import { forbidden } from "../../common/errors";

export interface PushAboneDto {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface PushAbonelikIptalDto {
  endpoint: string;
}

@Injectable()
export class PushSubscriptionService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * POST /push/abone — mevcut aktif abonelik (aynı endpoint) varsa güncelle, yoksa oluştur.
   * `userAgent` istemci gövdesinden ALINMAZ (güvenilmez); `User-Agent` header'ından okunur.
   */
  async abone(
    user: CurrentUser,
    dto: PushAboneDto,
    userAgent: string | null,
  ): Promise<{ basarili: true }> {
    if (!user.tenantId) throw forbidden("Push aboneliği yalnız firma kullanıcıları içindir");
    const db = this.prisma.forTenant(user.tenantId);

    const mevcut = await db.pushSubscription.findFirst({
      where: { endpoint: dto.endpoint, deletedAt: null },
    });

    if (mevcut) {
      await db.pushSubscription.update({
        where: { id: mevcut.id },
        data: {
          userId: user.userId,
          p256dh: dto.keys.p256dh,
          auth: dto.keys.auth,
          userAgent: userAgent ?? mevcut.userAgent,
          lastSeenAt: new Date(),
          deletedAt: null,
        },
      });
    } else {
      await db.pushSubscription.create({
        data: {
          tenantId: user.tenantId,
          userId: user.userId,
          endpoint: dto.endpoint,
          p256dh: dto.keys.p256dh,
          auth: dto.keys.auth,
          userAgent: userAgent ?? null,
          lastSeenAt: new Date(),
        },
      });
    }

    return { basarili: true };
  }

  /** POST /push/abonelik-iptal — yalnız kendi aboneliği; soft-delete. */
  async abonelikIptal(
    user: CurrentUser,
    dto: PushAbonelikIptalDto,
  ): Promise<{ basarili: true }> {
    if (!user.tenantId) return { basarili: true };
    const db = this.prisma.forTenant(user.tenantId);

    await db.pushSubscription.updateMany({
      where: { endpoint: dto.endpoint, userId: user.userId, deletedAt: null },
      data: { deletedAt: new Date() },
    });

    return { basarili: true };
  }
}
