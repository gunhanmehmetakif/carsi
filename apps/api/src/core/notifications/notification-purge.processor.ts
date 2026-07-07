import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from "@nestjs/common";
import { Queue, Worker } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import IORedis from "ioredis";
import { PrismaService } from "../prisma/prisma.service";
import { AlertsService } from "../alerts/alerts.service";

export const NOTIFICATION_PURGE_QUEUE = "notification-purge";

/** Retention: DEPLOY.md §6 öneri — 90 gün. */
const RETENTION_GUN = 90;

/**
 * NotificationPurgeProcessor — BullMQ Worker + tekrarlı retention job
 * (DEPLOY.md §6: "trash-purge ile aynı aile"; TrashProcessor deseniyle birebir:
 * Queue+Worker+repeat job tek sınıfta).
 *
 * - Her gün, `created_at` 90 günden eski VE `deleted_at IS NULL` olan `notification`
 *   kayıtlarını SOFT-DELETE eder (`deleted_at = now()`) — DEPLOY.md §6 açıkça
 *   "soft-delete" der (trash_item'ın aksine hard-delete DEĞİL); `notification_receipt`
 *   tablosunda ayrı bir `deleted_at` kolonu yoktur (SCHEMA.md §3.8), bu yüzden receipt
 *   satırlarına dokunulmaz — okuma tarafı zaten `notification.deletedAt: null` filtresi
 *   kullanır (bkz. NotificationService.list/unreadCount).
 * - `notification`/`notification_receipt` RLS'lidir (SCHEMA.md §3.7-3.8) — bu yüzden
 *   admin/bypass client KULLANILMAZ; her tenant için ayrı ayrı `prisma.forTenant(tenantId)`
 *   ile SET LOCAL app.tenant_id altında yazılır (ANA SESSION kararı #2 ile aynı ilke —
 *   push_subscription okumasında bypass yasaklanmıştı, notification-purge'de de sembolik
 *   olarak aynı kural uygulanır). Tenant id listesi `tenant` tablosunun kendisinden
 *   (RLS'siz platformca listelenebilir tablo — GET /firmalar ile aynı erişim) alınır.
 * - audit_log silinmez (append-only, SCHEMA.md §3.1).
 */
@Injectable()
export class NotificationPurgeProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationPurgeProcessor.name);

  private queueRedis!: IORedis;
  private workerRedis!: IORedis;
  private purgeQueue!: Queue;
  private worker!: Worker;

  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertsService,
  ) {}

  onModuleInit(): void {
    const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6399";

    this.queueRedis = new IORedis(redisUrl, { maxRetriesPerRequest: null });
    this.workerRedis = new IORedis(redisUrl, { maxRetriesPerRequest: null });

    this.purgeQueue = new Queue(NOTIFICATION_PURGE_QUEUE, {
      connection: this.queueRedis as unknown as ConnectionOptions,
    });

    this.worker = new Worker(
      NOTIFICATION_PURGE_QUEUE,
      async () => {
        await this.runPurge();
      },
      {
        connection: this.workerRedis as unknown as ConnectionOptions,
      },
    );

    this.worker.on("failed", (_job, err) => {
      void this.alerts
        .raise({
          severity: "uyari",
          kaynak: "notification-purge",
          mesaj: `Bildirim retention purge işi başarısız: ${err.message}`,
        })
        .catch(() => undefined);
    });

    void this.ensureRepeatJob();
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.purgeQueue?.close();
    await this.workerRedis?.quit();
    await this.queueRedis?.quit();
  }

  /** Her 24 saatte bir çalışacak tekrarlı purge job'ını ekler (retention gün bazlı — hourly gereksiz). */
  private async ensureRepeatJob(): Promise<void> {
    try {
      await this.purgeQueue.add(
        "purge",
        {},
        {
          repeat: { every: 24 * 60 * 60 * 1000 }, // 24 saat (ms)
          removeOnComplete: 10,
          removeOnFail: 50,
        },
      );
      this.logger.log("Notification-purge tekrarlı job hazır (her 24 saat).");
    } catch (err) {
      this.logger.warn(`Tekrarlı notification-purge job eklenemedi: ${String(err)}`);
    }
  }

  /**
   * Her aktif tenant için, RETENTION_GUN'dan eski + henüz silinmemiş notification
   * kayıtlarını soft-delete eder. Bir tenant'taki hata diğerlerini engellemez.
   */
  private async runPurge(): Promise<void> {
    const cutoff = new Date(Date.now() - RETENTION_GUN * 24 * 60 * 60 * 1000);

    // tenant tablosu RLS'lidir ama platform bağlamında (super_admin) tüm firmaları
    // listeleyebilme ihtiyacı GET /firmalar ile aynıdır — admin/bypass client burada
    // yalnız tenant id'lerini ENUMERATE etmek için kullanılır; asıl notification
    // yazımı forTenant() ile RLS altında yapılır.
    const tenants = await this.prisma.admin.tenant.findMany({
      where: { deletedAt: null },
      select: { id: true },
    });

    let toplamPurge = 0;

    for (const { id: tenantId } of tenants) {
      try {
        const db = this.prisma.forTenant(tenantId);
        const result = await db.notification.updateMany({
          where: { createdAt: { lt: cutoff }, deletedAt: null },
          data: { deletedAt: new Date() },
        });
        toplamPurge += result.count;
      } catch (err) {
        this.logger.error(
          `Notification purge hatası (tenant=${tenantId}): ${String(err)}`,
        );
        await this.alerts
          .raise({
            severity: "uyari",
            kaynak: "notification-purge",
            mesaj: `Notification purge başarısız (tenant=${tenantId}): ${String(err)}`,
          })
          .catch(() => undefined);
      }
    }

    if (toplamPurge > 0) {
      this.logger.log(`${toplamPurge} notification retention ile soft-silindi (>${RETENTION_GUN} gün).`);
    } else {
      this.logger.debug("Purge edilecek notification yok.");
    }
  }
}
