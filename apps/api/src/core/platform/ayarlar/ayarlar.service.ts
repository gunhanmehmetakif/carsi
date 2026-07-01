/**
 * AyarlarService — Platform bağlantı ayarları + e-posta şablonları (BACKEND.md §5.5).
 *
 * Bağlantılar (integration_setting):
 *   - getBaglantilar(): 'telegram' + 'uyari_eposta' kanallarını okur; bot_token maskelenir.
 *   - updateBaglantilar(): upsert; audit log.
 *   - testBaglantilar(): test uyarısı/maili gönderir.
 *
 * E-posta şablonları (email_template):
 *   - listeSablonlar(): tüm şablonların özet listesi.
 *   - getSablon(id): tek şablon detayı.
 *   - updateSablon(id, dto): subject/html güncelle; audit log.
 *   - onizleme(id, variables): şablonu verilen değişkenlerle render et.
 *
 * SCHEMA.md §3.3 + §3.5: global tablolar (RLS yok) → prisma.base/.admin.
 */
import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../../../common/audit.service";
import { MailService } from "../../mail/mail.service";
import { notFound } from "../../../common/errors";
import type { CurrentUser } from "../../../common/decorators/current-user.decorator";

// ---------------------------------------------------------------------------
// Yardımcı tipler
// ---------------------------------------------------------------------------

export interface BaglantilarDto {
  telegram: {
    aktif: boolean;
    botTokenMaskeli: string | null;
    chatId: string | null;
  };
  uyariEpostasi: {
    aktif: boolean;
    adres: string | null;
  };
}

export interface UpdateBaglantilarDto {
  telegram?: {
    aktif?: boolean;
    botToken?: string;
    chatId?: string;
  };
  uyariEpostasi?: {
    aktif?: boolean;
    adres?: string;
  };
}

export interface EmailTemplateSummaryDto {
  id: string;
  anahtar: string;
  ad: string;
  updatedAt: string;
}

export interface EmailTemplateDto {
  id: string;
  anahtar: string;
  ad: string;
  subject: string;
  html: string;
  placeholders: string[];
  updatedAt: string;
}

export interface UpdateEmailTemplateDto {
  subject?: string;
  html?: string;
}

export interface OnizlemeResponseDto {
  subject: string;
  html: string;
}

// ---------------------------------------------------------------------------
// Token maskeleme yardımcısı
// ---------------------------------------------------------------------------

/** Bot token'ı maskeler: "5876...:AAH..." → "5876...:AAH****" */
function maskeleBotToken(token: string | undefined): string | null {
  if (!token) return null;
  if (token.length <= 8) return "****";
  return token.slice(0, 8) + "****";
}

// ---------------------------------------------------------------------------
// AyarlarService
// ---------------------------------------------------------------------------

@Injectable()
export class AyarlarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
  ) {}

  // -------------------------------------------------------------------------
  // Bağlantılar — GET
  // -------------------------------------------------------------------------

  /**
   * Platform bağlantı ayarlarını döndürür.
   * global tablo (RLS yok) → prisma.base ile okunur.
   * bot_token yanıtta maskelenir (SCHEMA.md §3.5 "Token secret").
   */
  async getBaglantilar(): Promise<BaglantilarDto> {
    const [telegram, uyariEposta] = await Promise.all([
      this.prisma.base.integrationSetting.findUnique({ where: { kanal: "telegram" } }),
      this.prisma.base.integrationSetting.findUnique({ where: { kanal: "uyari_eposta" } }),
    ]);

    const telegramConfig = (telegram?.config ?? {}) as Record<string, string>;
    const uyariConfig = (uyariEposta?.config ?? {}) as Record<string, string>;

    return {
      telegram: {
        aktif: telegram?.aktif ?? false,
        botTokenMaskeli: maskeleBotToken(telegramConfig["bot_token"]),
        chatId: telegramConfig["chat_id"] ?? null,
      },
      uyariEpostasi: {
        aktif: uyariEposta?.aktif ?? false,
        adres: uyariConfig["email"] ?? null,
      },
    };
  }

  // -------------------------------------------------------------------------
  // Bağlantılar — PUT
  // -------------------------------------------------------------------------

  /**
   * Platform bağlantı ayarlarını günceller (upsert).
   * global tablo → prisma.admin (yazma için bypass gerekir).
   * Audit log yazılır.
   */
  async updateBaglantilar(
    dto: UpdateBaglantilarDto,
    actor: CurrentUser,
    ip?: string | null,
  ): Promise<BaglantilarDto> {
    const now = new Date();

    if (dto.telegram !== undefined) {
      // Mevcut config'i oku
      const mevcut = await this.prisma.base.integrationSetting.findUnique({
        where: { kanal: "telegram" },
      });
      const mevcutConfig = ((mevcut?.config ?? {}) as Record<string, string>);

      const yeniConfig: Record<string, string> = { ...mevcutConfig };
      if (dto.telegram.botToken !== undefined) {
        yeniConfig["bot_token"] = dto.telegram.botToken;
      }
      if (dto.telegram.chatId !== undefined) {
        yeniConfig["chat_id"] = dto.telegram.chatId;
      }

      const aktif = dto.telegram.aktif ?? mevcut?.aktif ?? false;

      await this.prisma.admin.integrationSetting.upsert({
        where: { kanal: "telegram" },
        create: { kanal: "telegram", config: yeniConfig, aktif, updatedAt: now, updatedBy: actor.userId },
        update: { config: yeniConfig, aktif, updatedAt: now, updatedBy: actor.userId },
      });

      await this.audit.log({
        action: "core.ayarlar.baglantilar.guncelle",
        resourceType: "integration_setting",
        resourceId: "telegram",
        oldValue: { aktif: mevcut?.aktif },
        newValue: { aktif, chatId: yeniConfig["chat_id"] },
        actorUserId: actor.userId,
        tenantId: null,
        ip,
        isRlsBypass: true,
      });
    }

    if (dto.uyariEpostasi !== undefined) {
      const mevcut = await this.prisma.base.integrationSetting.findUnique({
        where: { kanal: "uyari_eposta" },
      });
      const mevcutConfig = ((mevcut?.config ?? {}) as Record<string, string>);

      const yeniConfig: Record<string, string> = { ...mevcutConfig };
      if (dto.uyariEpostasi.adres !== undefined) {
        yeniConfig["email"] = dto.uyariEpostasi.adres;
      }

      const aktif = dto.uyariEpostasi.aktif ?? mevcut?.aktif ?? false;

      await this.prisma.admin.integrationSetting.upsert({
        where: { kanal: "uyari_eposta" },
        create: { kanal: "uyari_eposta", config: yeniConfig, aktif, updatedAt: now, updatedBy: actor.userId },
        update: { config: yeniConfig, aktif, updatedAt: now, updatedBy: actor.userId },
      });

      await this.audit.log({
        action: "core.ayarlar.baglantilar.guncelle",
        resourceType: "integration_setting",
        resourceId: "uyari_eposta",
        oldValue: { aktif: mevcut?.aktif },
        newValue: { aktif, adres: yeniConfig["email"] },
        actorUserId: actor.userId,
        tenantId: null,
        ip,
        isRlsBypass: true,
      });
    }

    return this.getBaglantilar();
  }

  // -------------------------------------------------------------------------
  // Bağlantılar — TEST
  // -------------------------------------------------------------------------

  /**
   * Belirtilen kanalın test uyarısı/mesajı gönderir.
   * 'telegram': Telegram Bot API'ye test mesajı gönderir.
   * 'uyari_eposta': Uyarı e-posta adresine test maili gönderir.
   * Kanal aktif + config geçerli olmalı; değilse hata döner.
   */
  async testBaglantilar(kanal: "telegram" | "uyari_eposta"): Promise<{ basarili: boolean; mesaj: string }> {
    if (kanal === "telegram") {
      return this.testTelegram();
    }
    return this.testUyariEpostasi();
  }

  private async testTelegram(): Promise<{ basarili: boolean; mesaj: string }> {
    const setting = await this.prisma.base.integrationSetting.findUnique({
      where: { kanal: "telegram" },
    });

    if (!setting?.aktif) {
      return { basarili: false, mesaj: "Telegram entegrasyonu aktif değil." };
    }

    const config = setting.config as Record<string, string>;
    const botToken = config["bot_token"];
    const chatId = config["chat_id"];

    if (!botToken || !chatId) {
      return { basarili: false, mesaj: "bot_token veya chat_id eksik." };
    }

    try {
      const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text: "[Kodbox TEST] Telegram bağlantısı başarıyla doğrulandı." }),
      });

      if (res.ok) {
        return { basarili: true, mesaj: "Telegram test mesajı başarıyla gönderildi." };
      }

      const hata = await res.text().catch(() => "");
      return { basarili: false, mesaj: `Telegram API hatası: HTTP ${res.status} — ${hata}` };
    } catch (err) {
      return { basarili: false, mesaj: `Telegram isteği başarısız: ${String(err)}` };
    }
  }

  private async testUyariEpostasi(): Promise<{ basarili: boolean; mesaj: string }> {
    const setting = await this.prisma.base.integrationSetting.findUnique({
      where: { kanal: "uyari_eposta" },
    });

    if (!setting?.aktif) {
      return { basarili: false, mesaj: "Uyarı e-postası entegrasyonu aktif değil." };
    }

    const config = setting.config as Record<string, string>;
    const email = config["email"];

    if (!email) {
      return { basarili: false, mesaj: "E-posta adresi tanımlı değil." };
    }

    try {
      await this.mail.enqueue({
        to: email,
        templateAnahtar: "sistem_uyarisi",
        variables: {
          severity: "info",
          kaynak: "test",
          mesaj: "Bu bir Kodbox test e-postasıdır. Entegrasyon başarıyla doğrulandı.",
        },
        tenantId: null,
      });
      return { basarili: true, mesaj: `Test e-postası ${email} adresine kuyruğa alındı.` };
    } catch (err) {
      return { basarili: false, mesaj: `E-posta kuyruğa alınamadı: ${String(err)}` };
    }
  }

  // -------------------------------------------------------------------------
  // E-posta şablonları — GET list
  // -------------------------------------------------------------------------

  /**
   * Tüm e-posta şablonlarının özet listesi.
   * global tablo → prisma.base.
   */
  async listeSablonlar(): Promise<EmailTemplateSummaryDto[]> {
    const sablonlar = await this.prisma.base.emailTemplate.findMany({
      orderBy: { anahtar: "asc" },
      select: { id: true, anahtar: true, ad: true, updatedAt: true },
    });

    return sablonlar.map((s) => ({
      id: s.id,
      anahtar: s.anahtar,
      ad: s.ad,
      updatedAt: s.updatedAt.toISOString(),
    }));
  }

  // -------------------------------------------------------------------------
  // E-posta şablonları — GET :id
  // -------------------------------------------------------------------------

  /**
   * Tek e-posta şablonu detayı.
   * global tablo → prisma.base.
   */
  async getSablon(id: string): Promise<EmailTemplateDto> {
    const sablon = await this.prisma.base.emailTemplate.findUnique({ where: { id } });
    if (!sablon) throw notFound("E-posta şablonu bulunamadı");

    return {
      id: sablon.id,
      anahtar: sablon.anahtar,
      ad: sablon.ad,
      subject: sablon.subject,
      html: sablon.html,
      placeholders: sablon.placeholders,
      updatedAt: sablon.updatedAt.toISOString(),
    };
  }

  // -------------------------------------------------------------------------
  // E-posta şablonları — PUT :id
  // -------------------------------------------------------------------------

  /**
   * E-posta şablonunu günceller (subject ve/veya html).
   * global tablo → prisma.admin (yazma için bypass).
   * Audit log yazılır.
   */
  async updateSablon(
    id: string,
    dto: UpdateEmailTemplateDto,
    actor: CurrentUser,
    ip?: string | null,
  ): Promise<EmailTemplateDto> {
    const mevcut = await this.prisma.base.emailTemplate.findUnique({ where: { id } });
    if (!mevcut) throw notFound("E-posta şablonu bulunamadı");

    const guncelleme: { subject?: string; html?: string; updatedAt: Date; updatedBy: string } = {
      updatedAt: new Date(),
      updatedBy: actor.userId,
    };

    if (dto.subject !== undefined) guncelleme.subject = dto.subject;
    if (dto.html !== undefined) guncelleme.html = dto.html;

    const guncel = await this.prisma.admin.emailTemplate.update({
      where: { id },
      data: guncelleme,
    });

    await this.audit.log({
      action: "core.ayarlar.eposta_sablon.guncelle",
      resourceType: "email_template",
      resourceId: id,
      oldValue: { subject: mevcut.subject, html: mevcut.html?.slice(0, 200) },
      newValue: { subject: guncel.subject, html: guncel.html?.slice(0, 200) },
      actorUserId: actor.userId,
      tenantId: null,
      ip,
      isRlsBypass: true,
    });

    return {
      id: guncel.id,
      anahtar: guncel.anahtar,
      ad: guncel.ad,
      subject: guncel.subject,
      html: guncel.html,
      placeholders: guncel.placeholders,
      updatedAt: guncel.updatedAt.toISOString(),
    };
  }

  // -------------------------------------------------------------------------
  // E-posta şablonları — önizleme render
  // -------------------------------------------------------------------------

  /**
   * Şablonu verilen değişkenlerle render eder (önizleme).
   * DB'ye yazma yoktur; yalnız {{key}} → değer ikamesi yapılır.
   */
  async onizleme(id: string, variables: Record<string, string>): Promise<OnizlemeResponseDto> {
    const sablon = await this.prisma.base.emailTemplate.findUnique({ where: { id } });
    if (!sablon) throw notFound("E-posta şablonu bulunamadı");

    const render = (tmpl: string): string =>
      tmpl.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, k: string) => variables[k] ?? `{{${k}}}`);

    return {
      subject: render(sablon.subject),
      html: render(sablon.html),
    };
  }
}
