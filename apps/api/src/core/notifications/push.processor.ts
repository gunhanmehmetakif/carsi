import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from "@nestjs/common";
import { Worker, ConnectionOptions } from "bullmq";
import IORedis, { Redis } from "ioredis";
import webpush from "web-push";

import { PrismaService } from "../prisma/prisma.service";
import { AlertsService } from "../alerts/alerts.service";
import { PUSH_QUEUE, PushJob } from "./push-queue.service";

/**
 * PushProcessor — BullMQ worker (DEPLOY.md §6: 'push' kuyruğu, SECURITY.md §10.1).
 *
 * VAPID: `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT` env'den okunur; herhangi
 * biri eksikse push GRACEFUL olarak devre dışı kalır (uygulama çökmez, AlertsService'e
 * bir kez uyarı düşülür, worker hiç başlamaz).
 *
 * ANA SESSION KİLİTLİ KARARI: `push_subscription` RLS'lidir → worker `prisma.forTenant(tenantId)`
 * ile okur (job payload'ındaki tenantId ile `SET LOCAL app.tenant_id`), bypass KULLANILMAZ.
 *
 * 404/410 → abonelik soft-delete (expired temizliği, SECURITY.md §10.1). Diğer hatalar
 * yutulur + loglanır (tek bir aboneliğin hatası diğerlerini engellemez).
 */
@Injectable()
export class PushProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PushProcessor.name);
  private connection?: Redis;
  private worker?: Worker<PushJob>;
  private vapidHazir = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertsService,
  ) {}

  onModuleInit(): void {
    const publicKey = process.env.VAPID_PUBLIC_KEY;
    const privateKey = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT;

    if (!publicKey || !privateKey || !subject) {
      this.logger.warn(
        "VAPID anahtarları tanımlı değil (VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY/VAPID_SUBJECT) — Web Push devre dışı.",
      );
      void this.alerts
        .raise({
          severity: "uyari",
          kaynak: "push",
          mesaj: "VAPID anahtarları eksik; Web Push worker'ı başlatılmadı.",
        })
        .catch(() => undefined);
      return;
    }

    webpush.setVapidDetails(subject, publicKey, privateKey);
    this.vapidHazir = true;

    this.connection = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6399", {
      maxRetriesPerRequest: null,
    });
    this.worker = new Worker<PushJob>(PUSH_QUEUE, (job) => this.handle(job.data), {
      connection: this.connection as unknown as ConnectionOptions,
    });

    this.worker.on("failed", (job, err) => {
      const exhausted = !job || job.attemptsMade >= (job.opts.attempts ?? 1);
      if (exhausted) {
        void this.alerts
          .raise({
            severity: "uyari",
            kaynak: "push",
            mesaj: `Push işi başarısız (tenant=${job?.data.tenantId ?? "?"}): ${err.message}`,
          })
          .catch(() => undefined);
      }
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.connection?.quit();
  }

  private async handle(data: PushJob): Promise<void> {
    if (!this.vapidHazir) return; // VAPID yoksa iş kuyruğa hiç girmemeli; savunma amaçlı.

    const db = this.prisma.forTenant(data.tenantId);
    const subs = await db.pushSubscription.findMany({
      where: { userId: { in: data.userIds }, deletedAt: null },
    });

    if (subs.length === 0) return;

    const body = JSON.stringify(data.payload);

    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            body,
          );
        } catch (err) {
          const statusCode =
            err && typeof err === "object" && "statusCode" in err
              ? (err as { statusCode: number }).statusCode
              : undefined;

          if (statusCode === 404 || statusCode === 410) {
            // Expired abonelik — soft-delete (SECURITY.md §10.1), tekrar denenmez.
            await db.pushSubscription
              .update({ where: { id: sub.id }, data: { deletedAt: new Date() } })
              .catch(() => undefined);
          } else {
            this.logger.error(
              `Push gönderilemedi (subscription=${sub.id}): ${String(err)}`,
            );
          }
        }
      }),
    );
  }
}
