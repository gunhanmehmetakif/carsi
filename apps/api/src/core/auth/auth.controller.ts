/**
 * AuthController — kimlik doğrulama endpoint'leri.
 * POST /auth/login | refresh | logout | forgot | reset | setup
 *
 * Rate-limit ve kilit mantığı AuthService içindedir (Redis).
 * Cookie yönetimi burada yapılır: httpOnly 'kodbox_rt'.
 */
import {
  Controller,
  Post,
  Body,
  Req,
  Res,
  Headers,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { AuthService } from "./auth.service";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { CurrentUser as CurrentUserType } from "../../common/decorators/current-user.decorator";
import { ClientIp } from "../../common/decorators/client-ip.decorator";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { unauthenticated } from "../../common/errors";
import {
  LoginSchema,
  ForgotSchema,
  ResetSchema,
  SetupSchema,
} from "./dto/auth.dto";
import type { LoginDto, ForgotDto, ResetDto, SetupDto } from "./dto/auth.dto";

/** Cookie adı — SECURITY.md §1, BUILD CONTRACT §2. */
const COOKIE_NAME = "kodbox_rt";

/** Cookie seçenekleri yardımcısı. */
function cookieOptions(ttlSec: number): {
  httpOnly: boolean;
  secure: boolean;
  sameSite: "lax";
  path: string;
  maxAge: number;
} {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: ttlSec * 1000,
  };
}

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /**
   * POST /api/v1/auth/login
   * Giriş yapar; access token + rotating refresh cookie döner.
   * Rate-limit: 5/dk IP+email (AuthService içinde Redis).
   */
  @Post("login")
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ZodValidationPipe(LoginSchema)) dto: LoginDto,
    @ClientIp() ip: string,
    @Headers("user-agent") userAgent: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(dto, ip, userAgent ?? null);

    res.cookie(COOKIE_NAME, result.refreshToken, cookieOptions(result.refreshTtlSec));

    return {
      data: {
        accessToken: result.accessToken,
        kullanici: result.kullanici,
      },
    };
  }

  /**
   * POST /api/v1/auth/refresh
   * Cookie'deki refresh token ile yeni access token; rotating (cookie güncellenir).
   */
  @Post("refresh")
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const refreshToken = (req.cookies as Record<string, string>)?.[COOKIE_NAME];
    if (!refreshToken) {
      throw unauthenticated("Oturum bulunamadı");
    }

    const result = await this.authService.refresh(refreshToken);

    res.cookie(
      COOKIE_NAME,
      result.newRefreshToken,
      cookieOptions(result.ttlSec),
    );

    return { data: { accessToken: result.accessToken } };
  }

  /**
   * POST /api/v1/auth/logout
   * Mevcut oturumu iptal eder; cookie temizlenir; soket düşürülür.
   */
  @Post("logout")
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async logout(
    @CurrentUser() user: CurrentUserType,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const refreshToken = (req.cookies as Record<string, string>)?.[COOKIE_NAME];
    if (refreshToken) {
      await this.authService.logout(user, refreshToken);
    }

    res.clearCookie(COOKIE_NAME, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    });

    return { data: { basarili: true } };
  }

  /**
   * POST /api/v1/auth/forgot
   * Şifre sıfırlama linki kuyruğa alır.
   * Enumeration koruması: hesap var/yok bilgisi sızdırılmaz.
   * Rate-limit: 3/sa IP+email.
   */
  @Post("forgot")
  @HttpCode(HttpStatus.OK)
  async forgot(
    @Body(new ZodValidationPipe(ForgotSchema)) dto: ForgotDto,
    @ClientIp() ip: string,
  ) {
    await this.authService.forgotPassword(dto.eposta, ip);
    // Her zaman aynı yanıt (enumeration koruması)
    return {
      data: {
        mesaj:
          "Eğer bu e-posta adresine kayıtlı bir hesap varsa sıfırlama bağlantısı gönderildi.",
      },
    };
  }

  /**
   * POST /api/v1/auth/reset
   * Sıfırlama token'ı ile yeni şifre belirler. Token tek kullanımlık + 1 saatlik.
   */
  @Post("reset")
  @HttpCode(HttpStatus.OK)
  async reset(@Body(new ZodValidationPipe(ResetSchema)) dto: ResetDto) {
    await this.authService.resetPassword(dto.token, dto.yeniSifre);
    return { data: { basarili: true } };
  }

  /**
   * POST /api/v1/auth/setup
   * Kurulum (davet) token'ı ile ilk şifre belirleme + oto-giriş.
   */
  @Post("setup")
  @HttpCode(HttpStatus.OK)
  async setup(
    @Body(new ZodValidationPipe(SetupSchema)) dto: SetupDto,
    @ClientIp() ip: string,
    @Headers("user-agent") userAgent: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.setup(
      dto.token,
      dto.yeniSifre,
      ip,
      userAgent ?? null,
    );

    res.cookie(COOKIE_NAME, result.refreshToken, cookieOptions(result.refreshTtlSec));

    return {
      data: {
        accessToken: result.accessToken,
        kullanici: result.kullanici,
      },
    };
  }
}
