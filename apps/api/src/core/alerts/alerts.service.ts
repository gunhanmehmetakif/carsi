import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { MailService } from "../mail/mail.service";
import { RealtimeService } from "../realtime/realtime.service";

/** BUILD CONTRACT §2 — AlertsService.raise() imzası sabittir; mail.processor.ts bu imzayı kullanır. */
export interface RaiseParams {
  severity: "info" | "uyari" | "kritik";
  kaynak?: string;
  mesaj: string;
}

/**
 * AlertsService — operasyonel uyarı merkezi (prd.md §Operasyonel Uyarılar & Entegrasyonlar).
 *
 * raise(): system_alert INSERT (global, admin client) ardından integration_setting'e göre
 *   e-posta (MailService) ve/veya Telegram bildirim gönderir.
 *   Mail/Telegram hatası uyarı üretimini ENGELLEMEZ (yutulur, loglanır).
 *
 * acknowledge(id): Uyarıyı görüldü olarak işaretler.
 * list(): Tüm system_alert kayıtlarını (yeniden eskiye) döndürür.
 */
@Injectable()
export class AlertsService {
  private readonly logger = new Logger(AlertsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly realtime: RealtimeService,
  ) {}

  async raise(a: RaiseParams): Promise<void> {
    // system_alert GLOBAL tablo (RLS yok) → admin (bypass) client ile yaz.
    const alert = await this.prisma.admin.systemAlert.create({
      data: {
        severity: a.severity,
        kaynak: a.kaynak ?? null,
        mesaj: a.mesaj,
      },
    });

    // Bağlı tüm platform_admin oturumlarına anlık yayın ('platform' odası) —
    // /admin panosundaki "Sistem Uyarıları" kartı bunu dinler.
    this.realtime.emitToPlatform("sistem.uyarisi", {
      id: alert.id,
      severity: alert.severity,
      mesaj: alert.mesaj,
      kaynak: alert.kaynak ?? undefined,
      createdAt: alert.createdAt.toISOString(),
    });

    // Bildirim kanalları paralel; herhangi birinin hatası diğerini ve uyarıyı bloklamaz.
    await Promise.allSettled([this.tryEmail(a), this.tryTelegram(a)]);
  }

  /** Uyarıyı "görüldü" olarak işaretler (acknowledgedAt = şimdi). */
  async acknowledge(id: string): Promise<void> {
    await this.prisma.admin.systemAlert.update({
      where: { id },
      data: { acknowledgedAt: new Date() },
    });
  }

  /** Tüm operasyonel uyarıları yeniden eskiye sıralar. */
  async list() {
    return this.prisma.admin.systemAlert.findMany({
      orderBy: { createdAt: "desc" },
    });
  }

  // ---------------------------------------------------------------------------
  // Özel bildirim yardımcıları
  // ---------------------------------------------------------------------------

  /** 'uyari_eposta' kanalı aktifse MailService üzerinden e-posta gönderir. */
  private async tryEmail(a: RaiseParams): Promise<void> {
    // Mail kanalının KENDİ arızasını yine mail ile bildirmeye çalışma: sonsuz
    // döngü olur (teslim hatası → alarm → mail → yine hata → alarm → ...).
    // Mail-kaynaklı uyarı DB + realtime + Telegram ile zaten görünür.
    if (a.kaynak === "mail") return;
    try {
      // integration_setting GLOBAL (RLS yok) → base client ile oku.
      const setting = await this.prisma.base.integrationSetting.findUnique({
        where: { kanal: "uyari_eposta" },
      });
      if (!setting?.aktif) return;

      const config = setting.config as Record<string, unknown>;
      const to = typeof config["email"] === "string" ? config["email"] : undefined;
      if (!to) {
        this.logger.warn("'uyari_eposta' kanalı aktif ama config.email tanımlı değil; e-posta atlandı.");
        return;
      }

      await this.mail.enqueue({
        to,
        templateAnahtar: "sistem_uyarisi",
        variables: {
          severity: a.severity,
          kaynak: a.kaynak ?? "sistem",
          mesaj: a.mesaj,
        },
        tenantId: null,
      });
    } catch (err) {
      // Hata yutulur — uyarı zaten DB'ye yazıldı; bildirim kanalı isteğe bağlı.
      this.logger.error(`Uyarı e-postası gönderilemedi: ${String(err)}`);
    }
  }

  /** 'telegram' kanalı aktifse Telegram Bot API üzerinden mesaj gönderir. */
  private async tryTelegram(a: RaiseParams): Promise<void> {
    try {
      const setting = await this.prisma.base.integrationSetting.findUnique({
        where: { kanal: "telegram" },
      });
      if (!setting?.aktif) return;

      const config = setting.config as Record<string, unknown>;
      const botToken = typeof config["bot_token"] === "string" ? config["bot_token"] : undefined;
      const chatId = typeof config["chat_id"] === "string" ? config["chat_id"] : undefined;

      if (!botToken || !chatId) {
        this.logger.warn("'telegram' kanalı aktif ama bot_token/chat_id eksik; Telegram atlandı.");
        return;
      }

      const kaynakEtiketi = a.kaynak ? `[${a.kaynak}] ` : "";
      const text = `[Kodbox ${a.severity.toUpperCase()}] ${kaynakEtiketi}${a.mesaj}`;
      const url = `https://api.telegram.org/bot${botToken}/sendMessage`;

      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text }),
      });

      if (!res.ok) {
        this.logger.warn(`Telegram Gönderim Hatası: HTTP ${res.status} — ${await res.text().catch(() => "")}`);
      }
    } catch (err) {
      // Hata yutulur — uyarı zaten DB'ye yazıldı; bildirim kanalı isteğe bağlı.
      this.logger.error(`Telegram uyarısı gönderilemedi: ${String(err)}`);
    }
  }
}
