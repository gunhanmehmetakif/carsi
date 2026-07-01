import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from "@nestjs/common";
import { Queue, ConnectionOptions } from "bullmq";
import IORedis, { Redis } from "ioredis";
import { PrismaService } from "../prisma/prisma.service";

/** Kuyruğa bırakılan e-posta işi (BUILD CONTRACT §2, BACKEND.md §5.6). */
export interface MailJob {
  emailLogId: string;
  to: string;
  subject: string;
  html: string;
  templateAnahtar: string;
}

export interface EnqueueParams {
  to: string;
  templateAnahtar: string;
  variables: Record<string, string>;
  tenantId?: string | null;
}

export const MAIL_QUEUE = "mail";

/**
 * MailService — merkezî kuyruklu mail servisi (prd.md Bildirim & E-posta).
 * Kodbox e-postayı doğrudan GÖNDERMEZ: şablonu DB'den render eder, email_log yazar,
 * BullMQ 'mail' kuyruğuna iş bırakır. Worker (MailProcessor) webhook'a {to,subject,html} POST eder.
 */
@Injectable()
export class MailService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MailService.name);
  private connection!: Redis;
  private queue!: Queue<MailJob>;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit(): void {
    this.connection = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6399", {
      maxRetriesPerRequest: null,
    });
    // BullMQ kendi bundled ioredis'ini (5.10) tiplerken direct ioredis 5.11 ile
    // tip çakışması olur; runtime API'leri aynı → ConnectionOptions'a cast.
    this.queue = new Queue(MAIL_QUEUE, {
      connection: this.connection as unknown as ConnectionOptions,
    }) as Queue<MailJob>;
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue?.close();
    await this.connection?.quit();
  }

  /** {{key}} placeholder'larını değişkenlerle doldurur. */
  private render(template: string, variables: Record<string, string>): string {
    return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, k: string) =>
      variables[k] ?? "",
    );
  }

  async enqueue(params: EnqueueParams): Promise<void> {
    const { to, templateAnahtar, variables, tenantId } = params;

    // Şablon global tablodan (RLS yok) — base client
    const tpl = await this.prisma.base.emailTemplate.findUnique({
      where: { anahtar: templateAnahtar },
    });

    const subject = tpl ? this.render(tpl.subject, variables) : `Kodbox: ${templateAnahtar}`;
    const html = tpl
      ? this.render(tpl.html, variables)
      : `<p>${this.render("{{mesaj}}", variables) || templateAnahtar}</p>`;

    // email_log RLS'e tabi (tenant_id). Platform maili (tenantId null) → admin/bypass.
    const log =
      tenantId != null
        ? await this.prisma.forTenant(tenantId).emailLog.create({
            data: { tenantId, alici: to, subject, templateAnahtar, durum: "kuyrukta" },
          })
        : await this.prisma.admin.emailLog.create({
            data: { tenantId: null, alici: to, subject, templateAnahtar, durum: "kuyrukta" },
          });

    await this.queue.add(
      "send",
      { emailLogId: log.id, to, subject, html, templateAnahtar },
      { attempts: 5, backoff: { type: "exponential", delay: 5000 }, removeOnComplete: 100, removeOnFail: 500 },
    );
    this.logger.log(`Mail kuyruğa alındı: ${templateAnahtar} → ${to}`);
  }
}
