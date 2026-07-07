import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from "@nestjs/common";
import { Queue, ConnectionOptions } from "bullmq";
import IORedis, { Redis } from "ioredis";

/** Kuyruğa bırakılan push işi (BACKEND.md §5.5-5.6, DEPLOY.md §6, SECURITY.md §10.1). */
export interface PushJob {
  tenantId: string;
  userIds: string[];
  /** Minimal payload (SECURITY.md §10.1 — PII/hassas veri push gövdesine konmaz). */
  payload: {
    id: string;
    baslik: string;
    govde: string | null;
    url: string;
  };
}

export const PUSH_QUEUE = "push";

/**
 * PushQueueService — Web Push işini BullMQ 'push' kuyruğuna bırakır (MailService deseniyle
 * birebir: Queue burada, Worker ayrı PushProcessor'da — DEPLOY.md §6).
 *
 * NotificationService.notify() bu servisi kullanır (`kanallar` içinde "push" varsa).
 * Kuyruğa ekleme hatası bildirim üretimini BLOKLAMAZ — çağıran taraf try/catch ile yutar.
 */
@Injectable()
export class PushQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PushQueueService.name);
  private connection!: Redis;
  private queue!: Queue<PushJob>;

  onModuleInit(): void {
    this.connection = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6399", {
      maxRetriesPerRequest: null,
    });
    // BullMQ kendi bundled ioredis'ini tiplerken direct ioredis ile tip çakışması olur;
    // runtime API'leri aynı → ConnectionOptions'a cast (mail.service.ts ile aynı desen).
    this.queue = new Queue(PUSH_QUEUE, {
      connection: this.connection as unknown as ConnectionOptions,
    }) as Queue<PushJob>;
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue?.close();
    await this.connection?.quit();
  }

  async enqueue(job: PushJob): Promise<void> {
    if (job.userIds.length === 0) return;
    await this.queue.add("send", job, {
      attempts: 5,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: 100,
      removeOnFail: 500,
    });
    this.logger.debug(`Push kuyruğa alındı: tenant=${job.tenantId} hedef=${job.userIds.length}`);
  }
}
