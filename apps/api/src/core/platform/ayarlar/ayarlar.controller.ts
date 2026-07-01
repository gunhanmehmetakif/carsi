/**
 * AyarlarController — Platform ayarlar (BACKEND.md §5.5).
 *
 * Bağlantılar (integration_setting — 'telegram' + 'uyari_eposta'):
 *   GET  /ayarlar/baglantilar          → BaglantilarDto (bot_token maskelenir)
 *   PUT  /ayarlar/baglantilar          → güncelle + audit
 *   POST /ayarlar/baglantilar/test     → test gönderimi ({ kanal })
 *
 * E-posta şablonları (email_template — DB'de, panelden düzenlenebilir):
 *   GET  /ayarlar/e-posta-sablonlari   → özet liste
 *   GET  /ayarlar/e-posta-sablonlari/:id     → detay (+ placeholder'lar)
 *   PUT  /ayarlar/e-posta-sablonlari/:id     → subject/html güncelle + audit
 *   POST /ayarlar/e-posta-sablonlari/:id/onizleme → render önizleme
 *
 * Tüm endpoint'ler: platform_admin, JwtAuthGuard + RolesGuard.
 */
import {
  Controller,
  Get,
  Put,
  Post,
  Body,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { z } from "zod";
import { JwtAuthGuard } from "../../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../../common/guards/roles.guard";
import { Roles } from "../../../common/decorators/roles.decorator";
import { CurrentUser as CurrentUserDecorator } from "../../../common/decorators/current-user.decorator";
import { ClientIp } from "../../../common/decorators/client-ip.decorator";
import type { CurrentUser } from "../../../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../../../common/pipes/zod-validation.pipe";
import { AyarlarService } from "./ayarlar.service";

// ---------------------------------------------------------------------------
// Zod şemaları
// ---------------------------------------------------------------------------

const UpdateBaglantilarSchema = z.object({
  telegram: z
    .object({
      aktif: z.boolean().optional(),
      botToken: z.string().min(1).optional(),
      chatId: z.string().min(1).optional(),
    })
    .optional(),
  uyariEpostasi: z
    .object({
      aktif: z.boolean().optional(),
      adres: z.string().email("Geçerli bir e-posta adresi girin").optional(),
    })
    .optional(),
});
type UpdateBaglantilarRequest = z.infer<typeof UpdateBaglantilarSchema>;

const TestBaglantilarSchema = z.object({
  kanal: z.enum(["telegram", "uyari_eposta"] as const, {
    error: "Kanal 'telegram' veya 'uyari_eposta' olmalıdır",
  }),
});
type TestBaglantilarRequest = z.infer<typeof TestBaglantilarSchema>;

const UpdateEmailTemplateSchema = z.object({
  subject: z.string().min(1, "Konu boş olamaz").optional(),
  html: z.string().min(1, "HTML içerik boş olamaz").optional(),
});
type UpdateEmailTemplateRequest = z.infer<typeof UpdateEmailTemplateSchema>;

const OnizlemeSchema = z.object({
  variables: z.record(z.string(), z.string()).default({}),
});
type OnizlemeRequest = z.infer<typeof OnizlemeSchema>;

// ---------------------------------------------------------------------------
// Controller
// ---------------------------------------------------------------------------

@Controller("ayarlar")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("platform_admin")
export class AyarlarController {
  constructor(private readonly ayarlarService: AyarlarService) {}

  // =========================================================================
  // Bağlantılar
  // =========================================================================

  /**
   * GET /api/v1/ayarlar/baglantilar
   * Telegram + uyarı e-posta kanalı ayarlarını döndürür.
   * bot_token yanıtta maskelenir; chatId ve email adresi açık döner.
   */
  @Get("baglantilar")
  async getBaglantilar() {
    const data = await this.ayarlarService.getBaglantilar();
    return { data };
  }

  /**
   * PUT /api/v1/ayarlar/baglantilar
   * Telegram/uyarı e-posta ayarlarını günceller (upsert).
   * Audit log: core.ayarlar.baglantilar.guncelle
   */
  @Put("baglantilar")
  @HttpCode(HttpStatus.OK)
  async updateBaglantilar(
    @Body(new ZodValidationPipe(UpdateBaglantilarSchema)) dto: UpdateBaglantilarRequest,
    @CurrentUserDecorator() user: CurrentUser,
    @ClientIp() ip: string,
  ) {
    const data = await this.ayarlarService.updateBaglantilar(dto, user, ip);
    return { data };
  }

  /**
   * POST /api/v1/ayarlar/baglantilar/test
   * Belirtilen kanalı test eder.
   * { kanal: "telegram" | "uyari_eposta" }
   * Yanıt: { basarili: boolean, mesaj: string }
   */
  @Post("baglantilar/test")
  @HttpCode(HttpStatus.OK)
  async testBaglantilar(
    @Body(new ZodValidationPipe(TestBaglantilarSchema)) dto: TestBaglantilarRequest,
  ) {
    const data = await this.ayarlarService.testBaglantilar(dto.kanal);
    return { data };
  }

  // =========================================================================
  // E-posta şablonları
  // =========================================================================

  /**
   * GET /api/v1/ayarlar/e-posta-sablonlari
   * Tüm e-posta şablonlarının özet listesi (id, anahtar, ad, updatedAt).
   */
  @Get("e-posta-sablonlari")
  async listeSablonlar() {
    const data = await this.ayarlarService.listeSablonlar();
    return { data };
  }

  /**
   * GET /api/v1/ayarlar/e-posta-sablonlari/:id
   * E-posta şablonu detayı (tüm alanlar + placeholder listesi).
   */
  @Get("e-posta-sablonlari/:id")
  async getSablon(@Param("id") id: string) {
    const data = await this.ayarlarService.getSablon(id);
    return { data };
  }

  /**
   * PUT /api/v1/ayarlar/e-posta-sablonlari/:id
   * E-posta şablonunu günceller (subject ve/veya html).
   * Audit log: core.ayarlar.eposta_sablon.guncelle
   */
  @Put("e-posta-sablonlari/:id")
  @HttpCode(HttpStatus.OK)
  async updateSablon(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(UpdateEmailTemplateSchema)) dto: UpdateEmailTemplateRequest,
    @CurrentUserDecorator() user: CurrentUser,
    @ClientIp() ip: string,
  ) {
    const data = await this.ayarlarService.updateSablon(id, dto, user, ip);
    return { data };
  }

  /**
   * POST /api/v1/ayarlar/e-posta-sablonlari/:id/onizleme
   * Şablonu verilen değişkenlerle render eder.
   * Gövde: { variables: { "ad": "Ahmet", "link": "https://..." } }
   * Yanıt: { subject: string, html: string } — DB'ye yazma yoktur.
   */
  @Post("e-posta-sablonlari/:id/onizleme")
  @HttpCode(HttpStatus.OK)
  async onizleme(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(OnizlemeSchema)) dto: OnizlemeRequest,
  ) {
    const data = await this.ayarlarService.onizleme(id, dto.variables);
    return { data };
  }
}
