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
      const deneme = job?.attemptsMade ?? 0;
      const toplam = job?.opts.attempts ?? 1;
      const exhausted = !job || deneme >= toplam;
      // Sebep görünür olsun (webhook URL, HTTP status, ETIMEDOUT/ENOTFOUND vb.).
      this.logger.warn(
        `Mail teslim denemesi başarısız (${deneme}/${toplam})` +
          `${exhausted ? " — DEAD LETTER" : ""}: ${err.message}`,
      );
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
    // Alıcı hem `to` hem `email` olarak gönderilir: bazı webhook alıcıları (n8n)
    // `body.email` okuyor. {to,subject,html} sözleşmesi korunur (yalnız alan eklenir).
    const body = JSON.stringify({
      to: data.to,
      email: data.to,
      subject: data.subject,
      html: data.html,
    });
    const signature = createHmac("sha256", secret).update(body).digest("hex");

    let res: Response;
    try {
      const headers: Record<string, string> = {
        "content-type": "application/json",
        "x-kodbox-signature": signature,
        // Ayırt edici UA — log'da tanımayı ve gerekiyorsa WAF allowlist'i kolaylaştırır.
        "user-agent": "Kodbox-Mailer/1.0",
      };
      // n8n "Header Auth" gibi statik header kimlik doğrulaması için: kanal
      // header adı+değeri env'den gelir (n8n credential ile birebir aynı olmalı).
      const authName = process.env.MAIL_WEBHOOK_AUTH_HEADER;
      const authValue = process.env.MAIL_WEBHOOK_AUTH_VALUE;
      if (authName && authValue) {
        headers[authName] = authValue;
      }

      res = await fetch(url, { method: "POST", headers, body });
    } catch (e) {
      // Node fetch bağlantı hatalarında message yalnız "fetch failed" der; asıl
      // sebep (ETIMEDOUT/ENOTFOUND/ECONNREFUSED) `cause.code`'ta gizli.
      const cause = (e as { cause?: { code?: string } }).cause;
      const kod = cause?.code ? ` [${cause.code}]` : "";
      throw new Error(
        `Webhook'a ulaşılamadı${kod}: ${(e as Error).message} (url=${url})`,
      );
    }
    if (!res.ok) {
      // Yanıt gövdesi 403/401'in KAYNAĞINI ayırt eder: Cloudflare (HTML "cloudflare"
      // + cf-ray) mı, yoksa n8n ("Authorization data is wrong!" gibi JSON) mı.
      const govde = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 300);
      throw new Error(`Webhook HTTP ${res.status} (url=${url}) — ${govde}`);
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
