import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from "@nestjs/common";
import { Worker, ConnectionOptions } from "bullmq";
import IORedis, { Redis } from "ioredis";
import { createHmac } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";
import { AlertsService } from "../alerts/alerts.service";
import { MAIL_QUEUE, MailJob } from "./mail.service";

/**
 * MailProcessor — BullMQ worker (DEPLOY.md §6: 'mail' kuyruğu).
 * Webhook'a {to,subject,html} POST eder (SECURITY.md §10: HMAC imzalı).
 * Başarıda email_log durum=gonderildi; kalıcı hatada dead_letter + operasyonel uyarı.
 */
@Injectable()
export class MailProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MailProcessor.name);
  private connection!: Redis;
  private worker!: Worker<MailJob>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertsService,
  ) {}

  onModuleInit(): void {
    this.connection = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6399", {
      maxRetriesPerRequest: null,
    });
    this.worker = new Worker<MailJob>(MAIL_QUEUE, (job) => this.handle(job.data), {
      connection: this.connection as unknown as ConnectionOptions,
    });
    this.worker.on("failed", (job, err) => {
      const exhausted = !job || job.attemptsMade >= (job.opts.attempts ?? 1);
      if (exhausted) void this.markDeadLetter(job?.data.emailLogId, err.message);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.connection?.quit();
  }

  private async handle(data: MailJob): Promise<void> {
    const url = process.env.MAIL_WEBHOOK_URL;
    const secret = process.env.MAIL_WEBHOOK_SECRET ?? "";
    if (!url) {
      throw new Error("MAIL_WEBHOOK_URL tanımlı değil");
    }
    const body = JSON.stringify({ to: data.to, subject: data.subject, html: data.html });
    const signature = createHmac("sha256", secret).update(body).digest("hex");

    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-kodbox-signature": signature },
      body,
    });
    if (!res.ok) {
      throw new Error(`Webhook ${res.status}`);
    }
    await this.prisma.admin.emailLog.update({
      where: { id: data.emailLogId },
      data: { durum: "gonderildi", sentAt: new Date() },
    });
    this.logger.log(`Mail gönderildi: ${data.templateAnahtar} → ${data.to}`);
  }

  private async markDeadLetter(emailLogId: string | undefined, hata: string): Promise<void> {
    if (emailLogId) {
      await this.prisma.admin.emailLog
        .update({ where: { id: emailLogId }, data: { durum: "dead_letter", hata } })
        .catch(() => undefined);
    }
    await this.alerts
      .raise({ severity: "uyari", kaynak: "mail", mesaj: `E-posta teslim edilemedi: ${hata}` })
      .catch(() => undefined);
  }
}
