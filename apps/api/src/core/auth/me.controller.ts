/**
 * MeController — kimlik doğrulanmış kullanıcı endpoint'leri.
 * GET/PATCH /me | GET /me/abilities | POST /me/sifre
 * GET/DELETE /me/oturumlar/:id | POST /me/2fa/enroll|verify|recovery
 * DELETE /me/2fa (TOTP veya kurtarma kodu ile kaldırma)
 *
 * Tüm route'larda JwtAuthGuard zorunlu (sınıf düzeyinde).
 */
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Req,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import type { Request } from "express";
import { AuthService } from "./auth.service";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { CurrentUser as CurrentUserType } from "../../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import {
  UpdateProfilSchema,
  ChangeSifreSchema,
  TwoFaVerifySchema,
  Disable2FaSchema,
} from "./dto/me.dto";
import type {
  UpdateProfilDto,
  ChangeSifreDto,
  TwoFaVerifyDto,
  Disable2FaDto,
} from "./dto/me.dto";

const COOKIE_NAME = "kodbox_rt";

@Controller("me")
@UseGuards(JwtAuthGuard)
export class MeController {
  constructor(private readonly authService: AuthService) {}

  /**
   * GET /api/v1/me
   * Oturum açmış kullanıcının profil bilgileri.
   */
  @Get()
  async getMe(@CurrentUser() user: CurrentUserType) {
    const data = await this.authService.getMe(user.userId);
    return { data };
  }

  /**
   * GET /api/v1/me/abilities
   * Efektif capability listesi (Entitlement ∩ Grant; platform_admin => ["*"]).
   */
  @Get("abilities")
  async getAbilities(@CurrentUser() user: CurrentUserType) {
    const data = await this.authService.getAbilities(user);
    return { data };
  }

  /**
   * PATCH /api/v1/me/profil
   * Ad veya profil resmi güncelleme.
   */
  @Patch("profil")
  async updateProfil(
    @CurrentUser() user: CurrentUserType,
    @Body(new ZodValidationPipe(UpdateProfilSchema)) dto: UpdateProfilDto,
  ) {
    const data = await this.authService.updateProfil(
      user.userId,
      user.tenantId,
      dto,
    );
    return { data };
  }

  /**
   * POST /api/v1/me/sifre
   * Şifre değiştirme (eski şifre doğrulama gerekli).
   */
  @Post("sifre")
  @HttpCode(HttpStatus.OK)
  async changeSifre(
    @CurrentUser() user: CurrentUserType,
    @Body(new ZodValidationPipe(ChangeSifreSchema)) dto: ChangeSifreDto,
  ) {
    await this.authService.changeSifre(user.userId, user.tenantId, dto);
    return { data: { basarili: true } };
  }

  /**
   * GET /api/v1/me/oturumlar
   * Aktif oturum/cihaz listesi; buCihaz alanı mevcut cookie'den tespit edilir.
   */
  @Get("oturumlar")
  async getOturumlar(@CurrentUser() user: CurrentUserType, @Req() req: Request) {
    const currentRefreshToken = (req.cookies as Record<string, string>)?.[COOKIE_NAME];
    const data = await this.authService.getOturumlar(
      user.userId,
      currentRefreshToken,
    );
    return { data };
  }

  /**
   * DELETE /api/v1/me/oturumlar/:id
   * Uzak oturumu iptal eder; ilgili soketi düşürür.
   */
  @Delete("oturumlar/:id")
  @HttpCode(HttpStatus.OK)
  async revokeOturum(
    @CurrentUser() user: CurrentUserType,
    @Param("id") sessionId: string,
  ) {
    await this.authService.revokeOturum(user, sessionId);
    return { data: { basarili: true } };
  }

  /* ================================================================ */
  /* 2FA (TOTP)                                                         */
  /* ================================================================ */

  /**
   * POST /api/v1/me/2fa/enroll
   * TOTP secret üretir, qrDataUrl + secret döndürür.
   * ikiFaAktif=false kalır; /me/2fa/verify ile etkinleşir.
   */
  @Post("2fa/enroll")
  @HttpCode(HttpStatus.OK)
  async enroll2FA(@CurrentUser() user: CurrentUserType) {
    const data = await this.authService.enroll2FA(user.userId, user.tenantId);
    return { data };
  }

  /**
   * POST /api/v1/me/2fa/verify
   * TOTP kodunu doğrular, 2FA'yı etkinleştirir.
   * Yanıt olarak kurtarma kodları döner (bir kez gösterilir).
   */
  @Post("2fa/verify")
  @HttpCode(HttpStatus.OK)
  async verify2FA(
    @CurrentUser() user: CurrentUserType,
    @Body(new ZodValidationPipe(TwoFaVerifySchema)) dto: TwoFaVerifyDto,
  ) {
    const data = await this.authService.verify2FA(
      user.userId,
      user.tenantId,
      dto.kod,
    );
    return { data };
  }

  /**
   * POST /api/v1/me/2fa/recovery
   * Mevcut TOTP kodunu doğrulayarak kurtarma kodlarını yeniler.
   * Yanıt olarak yeni kodlar döner (bir kez gösterilir).
   */
  @Post("2fa/recovery")
  @HttpCode(HttpStatus.OK)
  async recovery2FA(
    @CurrentUser() user: CurrentUserType,
    @Body(new ZodValidationPipe(TwoFaVerifySchema)) dto: TwoFaVerifyDto,
  ) {
    const data = await this.authService.regenerateRecoveryCodes(
      user.userId,
      user.tenantId,
      dto.kod,
    );
    return { data };
  }

  /**
   * DELETE /api/v1/me/2fa
   * Güncel TOTP kodu VEYA bir kurtarma kodu ile 2FA'yı kaldırır.
   */
  @Delete("2fa")
  @HttpCode(HttpStatus.OK)
  async disable2FA(
    @CurrentUser() user: CurrentUserType,
    @Body(new ZodValidationPipe(Disable2FaSchema)) dto: Disable2FaDto,
  ) {
    await this.authService.disable2FA(user.userId, user.tenantId, dto);
    return { data: { basarili: true } };
  }
}
