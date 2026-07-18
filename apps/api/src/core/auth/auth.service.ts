/**
 * AuthService — tüm kimlik + oturum + 2FA iş mantığı.
 *
 * Sorumluluklar:
 *   login / refresh / logout / forgot / reset / setup
 *   getMe / getAbilities / updateProfil / changeSifre
 *   getOturumlar / revokeOturum
 *   enroll2FA / verify2FA / regenerateRecoveryCodes
 *   verifyTotp (reusable helper — firmalar/trash kullanır)
 *
 * Güvenlik kararları:
 *   - Tüm user/session/auth_token işlemleri .admin client ile (auth bağlamında
 *     tenant bağlamı yoktur; platform_admin her zaman bypass gerektirir).
 *   - Şifre: bcryptjs cost 12 (SECURITY.md §2).
 *   - Refresh token: rotating, httpOnly cookie 'kodbox_rt', DB'de hash'li.
 *   - TOTP secret: CryptoService ile şifreli (platform kapsamı, KEK — SECURITY.md §13).
 *   - Recovery code: bcrypt hash'li, tek kullanım (8 adet, 10 hex char).
 *   - Rate limit: Redis sayaç (IP+email), login 5/dk, forgot 3/sa.
 *   - Ardışık başarısız login → hesap kilidi (Redis, 15 dk).
 *   - Enumeration koruması: forgot her zaman aynı yanıt.
 */
import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Optional,
  Logger,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { JwtSignOptions } from "@nestjs/jwt";
import { createHash, randomBytes, randomInt } from "node:crypto";
import * as bcrypt from "bcryptjs";
import { generateSecret as otpGenerateSecret, generateURI as otpGenerateURI, verifySync as otpVerifySync } from "otplib";
import * as QRCode from "qrcode";
import IORedis, { Redis } from "ioredis";

import { PrismaService } from "../prisma/prisma.service";
import { AuditService } from "../../common/audit.service";
import { AbilityService } from "../../common/ability.service";
import { MailService } from "../mail/mail.service";
import { CryptoService } from "../crypto/crypto.service";
import { RealtimeService } from "../realtime/realtime.service";
import {
  forbidden,
  notFound,
  rateLimited,
  twoFaRequired,
  unauthenticated,
  validation,
} from "../../common/errors";
import type { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { LoginDto } from "./dto/auth.dto";
import type { UpdateProfilDto, ChangeSifreDto } from "./dto/me.dto";

/* ------------------------------------------------------------------ */
/* Tipler                                                               */
/* ------------------------------------------------------------------ */

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  refreshTtlSec: number;
  kullanici: {
    id: string;
    ad: string;
    eposta: string;
    rol: string;
    tenantId: string | null;
  };
}

/**
 * İkinci faktör doğrulama girdisi. Hassas işlemlerde (2FA kaldır/yenile, firma/
 * modül silme) kimliği yeniden doğrulamak için: TOTP kodu **veya** kurtarma kodu
 * **veya** (e-posta doğrulama kodu + hesap şifresi).
 */
export interface IkinciFaktor {
  totpKodu?: string;
  kurtarmaKodu?: string;
  epostaKodu?: string;
  sifre?: string;
}

/* ------------------------------------------------------------------ */

/** Ardışık başarısız login sayısı bu eşiği geçince hesap kilitlenir. */
const LOGIN_FAIL_THRESHOLD = 5;
/** Kilit süresi (saniye). */
const LOGIN_LOCK_TTL_SEC = 900; // 15 dakika
/** Login rate limit: pencere (saniye). */
const LOGIN_RL_WINDOW_SEC = 60;
/** Login rate limit: maksimum deneme sayısı. */
const LOGIN_RL_LIMIT = 5;
/** Forgot rate limit: pencere (saniye). */
const FORGOT_RL_WINDOW_SEC = 3600; // 1 saat
/** Forgot rate limit: maksimum deneme sayısı. */
const FORGOT_RL_LIMIT = 3;
/** Refresh token TTL varsayılanı (7 gün, saniye). */
const REFRESH_TTL_DEFAULT_SEC = 60 * 60 * 24 * 7;
/** Refresh token TTL "beni hatırla" (30 gün, saniye). */
const REFRESH_TTL_REMEMBER_SEC = 60 * 60 * 24 * 30;
/** Sıfırlama token süresi (1 saat). */
const RESET_TOKEN_TTL_SEC = 3600;
/**
 * TOTP doğrulamada kabul edilen saat kayması toleransı (saniye).
 * otplib varsayılanı 0'dır (sıfır tolerans) → telefon saat kayması + kullanıcının
 * kodu yazma + ağ gecikmesi yüzünden kod bir sonraki 30sn'lik adıma düşünce
 * reddedilir. ±30 sn (window:1 muadili) gerçek dünyada standart tolerans.
 */
const TOTP_EPOCH_TOLERANCE = 30;
/** 2FA doğrulama rate limit: pencere (saniye). */
const TWOFA_RL_WINDOW_SEC = 60;
/** 2FA doğrulama rate limit: maksimum deneme sayısı (per kullanıcı). */
const TWOFA_RL_LIMIT = 5;
/** Başarılı TOTP kodunun tekrar kullanımını engelleme penceresi (saniye). */
const TOTP_REPLAY_TTL_SEC = 90;
/** E-posta doğrulama kodu geçerlilik süresi (saniye). */
const EMAIL_CODE_TTL_SEC = 600; // 10 dakika
/** E-posta kodu gönderme rate limit: pencere (saniye). */
const EMAIL_CODE_RL_WINDOW_SEC = 600;
/** E-posta kodu gönderme rate limit: maksimum istek (per kullanıcı). */
const EMAIL_CODE_RL_LIMIT = 3;

@Injectable()
export class AuthService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AuthService.name);
  private redis!: Redis;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly auditService: AuditService,
    private readonly abilityService: AbilityService,
    private readonly mailService: MailService,
    private readonly crypto: CryptoService,
    @Optional() private readonly realtimeService?: RealtimeService,
  ) {}

  onModuleInit(): void {
    this.redis = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6399", {
      maxRetriesPerRequest: null,
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis?.quit();
  }

  /* ================================================================ */
  /* Auth akışları                                                      */
  /* ================================================================ */

  /**
   * POST /auth/login
   * Rate-limit (IP+email 5/dk), ardışık hata kilidi, audit log.
   */
  async login(
    dto: LoginDto,
    ip: string,
    userAgent: string | null,
  ): Promise<LoginResult> {
    const { eposta, sifre, beniHatirla } = dto;
    const emailLower = eposta.toLowerCase().trim();

    // 1. Rate limit (IP + email)
    await this.checkRateLimit(
      `auth:rl:login:${ip}:${emailLower}`,
      LOGIN_RL_LIMIT,
      LOGIN_RL_WINDOW_SEC,
    );

    // 2. Kullanıcıyı bul (admin/bypass — login'de tenant bağlamı yok)
    const user = await this.prisma.admin.user.findFirst({
      where: { eposta: emailLower, deletedAt: null },
    });

    // 3. Hesap kilidi kontrolü
    if (user) {
      const locked = await this.redis.get(`auth:lock:${user.id}`);
      if (locked) {
        throw unauthenticated(
          "Hesap geçici olarak kilitlendi. Lütfen daha sonra tekrar deneyin.",
        );
      }
    }

    // 4. Şifre doğrulama (kullanıcı yoksa veya şifre set edilmemişse hata)
    let passwordValid = false;
    if (user?.sifreHash) {
      passwordValid = await bcrypt.compare(sifre, user.sifreHash);
    } else if (user && !user.sifreHash) {
      // Henüz kurulum yapılmamış kullanıcı — şifre yok
      throw unauthenticated("E-posta veya şifre hatalı");
    }

    if (!user || !passwordValid) {
      if (user) {
        await this.incrementFailureCounter(user.id);
        await this.auditService.log({
          action: "core.kullanici.login_basarisiz",
          actorUserId: user.id,
          tenantId: user.tenantId,
          ip,
          resourceType: "user",
          resourceId: user.id,
        });
      } else {
        // Kullanıcı bulunamadı — aynı hata mesajı (enumeration koruması)
        this.logger.debug(`Login başarısız: eposta bulunamadı (${emailLower})`);
      }
      throw unauthenticated("E-posta veya şifre hatalı");
    }

    // 5. Başarılı giriş — hata sayacını sıfırla
    await this.redis.del(`auth:fail:${user.id}`);
    await this.redis.del(`auth:lock:${user.id}`);

    // 6. Yeni cihaz tespiti (session oluşturulmadan önce kontrol et)
    const isNewDevice = await this.detectNewDevice(user.id, userAgent);

    // 7. Oturum oluştur
    const refreshTtlSec = beniHatirla
      ? REFRESH_TTL_REMEMBER_SEC
      : REFRESH_TTL_DEFAULT_SEC;
    const { accessToken, refreshToken, sessionId } = await this.createSession(
      user.id,
      ip,
      userAgent,
      refreshTtlSec,
      { id: user.id, tenantId: user.tenantId, rol: user.rol },
    );

    // 8. son_giris_at güncelle
    await this.prisma.admin.user.update({
      where: { id: user.id },
      data: { sonGirisAt: new Date(), updatedAt: new Date() },
    });

    // 9. Yeni cihaz bildirimi (mail kuyruğa)
    if (isNewDevice) {
      void this.mailService
        .enqueue({
          to: user.eposta,
          templateAnahtar: "yeni_cihaz",
          variables: {
            ad: user.ad,
            ip: ip || "bilinmiyor",
            cihaz: userAgent || "bilinmiyor",
            tarih: new Date().toLocaleString("tr-TR"),
          },
          tenantId: user.tenantId,
        })
        .catch((err: unknown) =>
          this.logger.warn(`Yeni cihaz maili gönderilemedi: ${String(err)}`),
        );
    }

    // 10. Audit
    await this.auditService.log({
      action: "core.kullanici.login",
      actorUserId: user.id,
      tenantId: user.tenantId,
      ip,
      resourceType: "session",
      resourceId: sessionId,
    });

    return {
      accessToken,
      refreshToken,
      refreshTtlSec,
      kullanici: {
        id: user.id,
        ad: user.ad,
        eposta: user.eposta,
        rol: user.rol,
        tenantId: user.tenantId,
      },
    };
  }

  /**
   * POST /auth/refresh — cookie'deki refresh token ile yeni access token.
   * Rotating refresh: mevcut token revoke edilip yeni token set edilir.
   */
  async refresh(refreshToken: string): Promise<{
    accessToken: string;
    newRefreshToken: string;
    ttlSec: number;
  }> {
    const hash = this.hashToken(refreshToken);
    const session = await this.prisma.admin.session.findUnique({
      where: { refreshTokenHash: hash },
      include: { user: true },
    });

    if (!session) throw unauthenticated("Oturum bulunamadı");
    if (session.revokedAt) throw unauthenticated("Oturum iptal edilmiş");
    if (session.expiresAt < new Date()) throw unauthenticated("Oturum süresi dolmuş");
    // Kullanıcı silinmişse (soft delete) oturumu tazeleme — silme anında sessionlar
    // revoke edilse de bu, denetim kaçağına karşı ikinci savunma hattıdır.
    if (session.user.deletedAt) throw unauthenticated("Hesap kapatılmış");

    // Rotate: yeni refresh token oluştur
    const newRefreshToken = this.generateSecureToken();
    const newHash = this.hashToken(newRefreshToken);

    const now = new Date();
    const remainingMs = session.expiresAt.getTime() - now.getTime();
    const ttlSec = Math.max(Math.floor(remainingMs / 1000), 0);

    await this.prisma.admin.session.update({
      where: { id: session.id },
      data: { refreshTokenHash: newHash, sonAktiviteAt: now },
    });

    const accessToken = this.signAccessToken(session.user);

    return { accessToken, newRefreshToken, ttlSec };
  }

  /**
   * POST /auth/logout — refresh token'ı revoke et, soket düşür.
   */
  async logout(currentUser: CurrentUser, refreshToken: string): Promise<void> {
    const hash = this.hashToken(refreshToken);
    const session = await this.prisma.admin.session.findUnique({
      where: { refreshTokenHash: hash },
    });

    if (!session || session.userId !== currentUser.userId) return;
    if (session.revokedAt) return;

    await this.prisma.admin.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });

    // Socket revocation
    this.realtimeService?.revokeSession(currentUser.userId, session.id);

    await this.auditService.log({
      action: "core.kullanici.logout",
      actorUserId: currentUser.userId,
      tenantId: currentUser.tenantId,
      resourceType: "session",
      resourceId: session.id,
    });
  }

  /**
   * POST /auth/forgot
   * Rate-limit 3/sa (IP+email). Enumeration YOK — her zaman 200.
   * Var olan hesap için 1 saatlik sıfırlama linki MailService'e kuyruğa alır.
   */
  async forgotPassword(eposta: string, ip: string): Promise<void> {
    const emailLower = eposta.toLowerCase().trim();

    // Rate limit
    await this.checkRateLimit(
      `auth:rl:forgot:${ip}:${emailLower}`,
      FORGOT_RL_LIMIT,
      FORGOT_RL_WINDOW_SEC,
    );

    // Kullanıcıyı bul — hata fırlatma (enumeration koruması)
    const user = await this.prisma.admin.user.findFirst({
      where: { eposta: emailLower, deletedAt: null },
    });

    if (!user || !user.sifreHash) {
      // Hesap yok veya kurulmamış — aynı yanıt (enumeration koruması)
      this.logger.debug(`Forgot: kullanıcı bulunamadı (${emailLower})`);
      return;
    }

    // Önceki kullanılmamış sıfırlama token'larını iptal et
    await this.prisma.admin.authToken.updateMany({
      where: {
        userId: user.id,
        tip: "sifirlama",
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { usedAt: new Date() },
    });

    // Yeni token oluştur
    const token = this.generateSecureToken();
    const tokenHash = this.hashToken(token);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_SEC * 1000);

    await this.prisma.admin.authToken.create({
      data: {
        userId: user.id,
        tip: "sifirlama",
        tokenHash,
        expiresAt,
      },
    });

    const webBase = process.env.WEB_BASE_URL ?? "https://my.kodbox.com.tr";
    const link = `${webBase}/sifre-sifirla/${token}`;

    void this.mailService
      .enqueue({
        to: user.eposta,
        templateAnahtar: "sifre_sifirlama",
        variables: { ad: user.ad, link },
        tenantId: user.tenantId,
      })
      .catch((err: unknown) =>
        this.logger.warn(`Sıfırlama maili gönderilemedi: ${String(err)}`),
      );

    await this.auditService.log({
      action: "core.kullanici.sifre_sifirlama_talep",
      actorUserId: user.id,
      tenantId: user.tenantId,
      ip,
      resourceType: "user",
      resourceId: user.id,
    });
  }

  /**
   * POST /auth/reset — token ile yeni şifre belirle.
   */
  async resetPassword(token: string, yeniSifre: string): Promise<void> {
    const tokenHash = this.hashToken(token);

    const authToken = await this.prisma.admin.authToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (
      !authToken ||
      authToken.tip !== "sifirlama" ||
      authToken.usedAt ||
      authToken.expiresAt < new Date()
    ) {
      throw validation({ token: "Geçersiz veya süresi dolmuş bağlantı" });
    }

    const sifreHash = await bcrypt.hash(yeniSifre, 12);

    await Promise.all([
      this.prisma.admin.user.update({
        where: { id: authToken.userId },
        data: { sifreHash, updatedAt: new Date(), updatedBy: authToken.userId },
      }),
      this.prisma.admin.authToken.update({
        where: { id: authToken.id },
        data: { usedAt: new Date() },
      }),
    ]);

    await this.auditService.log({
      action: "core.kullanici.sifre_sifirla",
      actorUserId: authToken.userId,
      tenantId: authToken.user.tenantId,
      resourceType: "user",
      resourceId: authToken.userId,
    });
  }

  /**
   * POST /auth/setup — kurulum (davet) token'ı ile ilk şifre + oto-giriş.
   */
  async setup(
    token: string,
    yeniSifre: string,
    ip: string,
    userAgent: string | null,
  ): Promise<LoginResult> {
    const tokenHash = this.hashToken(token);

    const authToken = await this.prisma.admin.authToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (
      !authToken ||
      authToken.tip !== "kurulum" ||
      authToken.usedAt ||
      authToken.expiresAt < new Date()
    ) {
      throw validation({ token: "Geçersiz veya süresi dolmuş kurulum bağlantısı" });
    }

    const user = authToken.user;
    const sifreHash = await bcrypt.hash(yeniSifre, 12);

    await Promise.all([
      this.prisma.admin.user.update({
        where: { id: user.id },
        data: { sifreHash, sonGirisAt: new Date(), updatedAt: new Date() },
      }),
      this.prisma.admin.authToken.update({
        where: { id: authToken.id },
        data: { usedAt: new Date() },
      }),
    ]);

    // Oto-giriş
    const { accessToken, refreshToken, sessionId } = await this.createSession(
      user.id,
      ip,
      userAgent,
      REFRESH_TTL_DEFAULT_SEC,
      { id: user.id, tenantId: user.tenantId, rol: user.rol },
    );

    await this.auditService.log({
      action: "core.kullanici.kurulum_tamamla",
      actorUserId: user.id,
      tenantId: user.tenantId,
      ip,
      resourceType: "user",
      resourceId: user.id,
    });

    this.logger.log(`Kurulum tamamlandı: userId=${user.id}, sessionId=${sessionId}`);

    return {
      accessToken,
      refreshToken,
      refreshTtlSec: REFRESH_TTL_DEFAULT_SEC,
      kullanici: {
        id: user.id,
        ad: user.ad,
        eposta: user.eposta,
        rol: user.rol,
        tenantId: user.tenantId,
      },
    };
  }

  /* ================================================================ */
  /* Me akışları                                                        */
  /* ================================================================ */

  /** GET /me */
  async getMe(userId: string): Promise<{
    id: string;
    ad: string;
    eposta: string;
    rol: string;
    tenantId: string | null;
    profilResimUrl: string | null;
    ikiFaAktif: boolean;
  }> {
    const user = await this.prisma.admin.user.findUnique({
      where: { id: userId },
    });
    if (!user) throw notFound("Kullanıcı bulunamadı");
    return this.toMeDto(user);
  }

  /**
   * GET /me/abilities — efektif capability'ler + salt-okunur (dondurulmuş) modüller.
   *
   * Gizli/silindi modüllerin capability'leri `getEffectiveCapabilities` içinde zaten
   * düşürülür; dondurulmuş modüller ise istemcinin yazma butonlarını gizleyebilmesi
   * için ayrıca bildirilir (MODULE-STANDARD §1.4 üç katmanlı gizleme).
   */
  async getAbilities(
    user: CurrentUser,
  ): Promise<{ capabilities: string[]; dondurulmusModuller: string[] }> {
    const [capabilities, dondurulmusModuller] = await Promise.all([
      this.abilityService.getEffectiveCapabilities(user),
      this.abilityService.dondurulmusModuller(user),
    ]);
    return { capabilities, dondurulmusModuller };
  }

  /** PATCH /me/profil */
  async updateProfil(
    userId: string,
    tenantId: string | null,
    dto: UpdateProfilDto,
  ): Promise<{
    id: string;
    ad: string;
    eposta: string;
    rol: string;
    tenantId: string | null;
    profilResimUrl: string | null;
    ikiFaAktif: boolean;
  }> {
    const existing = await this.prisma.admin.user.findUnique({
      where: { id: userId },
    });
    if (!existing) throw notFound("Kullanıcı bulunamadı");

    const updateData: Record<string, unknown> = { updatedAt: new Date(), updatedBy: userId };
    if (dto.ad !== undefined) updateData.ad = dto.ad;
    if (dto.profilResimUrl !== undefined) updateData.profilResimUrl = dto.profilResimUrl;

    const updated = await this.prisma.admin.user.update({
      where: { id: userId },
      data: updateData,
    });

    await this.auditService.log({
      action: "core.kullanici.profil_guncelle",
      actorUserId: userId,
      tenantId,
      resourceType: "user",
      resourceId: userId,
      oldValue: { ad: existing.ad, profilResimUrl: existing.profilResimUrl },
      newValue: { ad: updated.ad, profilResimUrl: updated.profilResimUrl },
    });

    return this.toMeDto(updated);
  }

  /** POST /me/sifre */
  async changeSifre(
    userId: string,
    tenantId: string | null,
    dto: ChangeSifreDto,
  ): Promise<void> {
    const user = await this.prisma.admin.user.findUnique({ where: { id: userId } });
    if (!user) throw notFound("Kullanıcı bulunamadı");

    if (!user.sifreHash) {
      throw forbidden("Hesabınız henüz kurulmamış");
    }

    const valid = await bcrypt.compare(dto.eskiSifre, user.sifreHash);
    if (!valid) {
      throw validation({ eskiSifre: "Eski şifre hatalı" });
    }

    const sifreHash = await bcrypt.hash(dto.yeniSifre, 12);

    await this.prisma.admin.user.update({
      where: { id: userId },
      data: { sifreHash, updatedAt: new Date(), updatedBy: userId },
    });

    await this.auditService.log({
      action: "core.kullanici.sifre_degistir",
      actorUserId: userId,
      tenantId,
      resourceType: "user",
      resourceId: userId,
    });
  }

  /** GET /me/oturumlar */
  async getOturumlar(
    userId: string,
    currentRefreshToken?: string,
  ): Promise<
    {
      id: string;
      userAgent: string | null;
      ip: string | null;
      sonAktiviteAt: string | null;
      createdAt: string;
      buCihaz: boolean;
    }[]
  > {
    const sessions = await this.prisma.admin.session.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });

    const currentHash = currentRefreshToken
      ? this.hashToken(currentRefreshToken)
      : null;

    return sessions.map((s) => ({
      id: s.id,
      userAgent: s.userAgent,
      ip: s.ip,
      sonAktiviteAt: s.sonAktiviteAt?.toISOString() ?? null,
      createdAt: s.createdAt.toISOString(),
      buCihaz: currentHash !== null && s.refreshTokenHash === currentHash,
    }));
  }

  /** DELETE /me/oturumlar/:id */
  async revokeOturum(currentUser: CurrentUser, sessionId: string): Promise<void> {
    const session = await this.prisma.admin.session.findUnique({
      where: { id: sessionId },
    });

    if (!session || session.userId !== currentUser.userId) {
      throw notFound("Oturum bulunamadı");
    }

    if (session.revokedAt) return; // Zaten iptal edilmiş

    await this.prisma.admin.session.update({
      where: { id: sessionId },
      data: { revokedAt: new Date() },
    });

    this.realtimeService?.revokeSession(currentUser.userId, sessionId);

    await this.auditService.log({
      action: "core.oturum.iptal",
      actorUserId: currentUser.userId,
      tenantId: currentUser.tenantId,
      resourceType: "session",
      resourceId: sessionId,
    });
  }

  /* ================================================================ */
  /* 2FA (TOTP)                                                         */
  /* ================================================================ */

  /**
   * POST /me/2fa/enroll
   * Yeni TOTP secret üretir, şifreli saklar, QR dataURL döndürür.
   * ikiFaAktif=false kalır; verify ile etkinleşir.
   */
  async enroll2FA(
    userId: string,
    tenantId: string | null,
  ): Promise<{ otpauthUri: string; secret: string; qrDataUrl: string }> {
    const user = await this.prisma.admin.user.findUnique({ where: { id: userId } });
    if (!user) throw notFound("Kullanıcı bulunamadı");

    // Zaten aktif 2FA'nın secret'ı sessizce ezilmesin (ikiFaAktif=false'a düşme
    // backdoor'u kapatılır). Yeniden kurmak için önce kaldırma akışı gerekir.
    if (user.ikiFaAktif) {
      throw forbidden("2FA zaten aktif. Yeniden kurmak için önce kaldırın.");
    }

    const secret = otpGenerateSecret();
    // otplib v13 generateURI: label = hesap, issuer = uygulama adı
    const otpauthUri = otpGenerateURI({ label: user.eposta, issuer: "Kodbox", secret });
    const qrDataUrl = await QRCode.toDataURL(otpauthUri);

    // TOTP secret platform kapsamında şifrelenir (tenantId=null) — SECURITY.md §13.
    // AAD userId'ye bağlı: bir kullanıcının şifreli secret'ı başka bir user satırına
    // taşınamaz.
    const encryptedSecret = await this.crypto.sifrele(
      null,
      { tablo: "user", kolon: "totp_secret", satirId: userId },
      secret,
    );

    await this.prisma.admin.user.update({
      where: { id: userId },
      data: {
        totpSecret: encryptedSecret,
        ikiFaAktif: false, // Verify ile etkinleşir
        updatedAt: new Date(),
      },
    });

    await this.auditService.log({
      action: "core.kullanici.2fa_enroll_baslat",
      actorUserId: userId,
      tenantId,
      resourceType: "user",
      resourceId: userId,
    });

    return { otpauthUri, secret, qrDataUrl };
  }

  /**
   * POST /me/2fa/verify
   * TOTP kodunu doğrular, 2FA'yı etkinleştirir, kurtarma kodları üretip döndürür.
   */
  async verify2FA(
    userId: string,
    tenantId: string | null,
    kod: string,
  ): Promise<{ kodlar: string[] }> {
    await this.checkRateLimit(
      `2fa:verify:${userId}`,
      TWOFA_RL_LIMIT,
      TWOFA_RL_WINDOW_SEC,
    );

    const user = await this.prisma.admin.user.findUnique({ where: { id: userId } });
    if (!user) throw notFound("Kullanıcı bulunamadı");

    if (!user.totpSecret) {
      throw validation({ kod: "Önce 2FA kayıt işlemini başlatın (/me/2fa/enroll)" });
    }

    const secret = await this.crypto.coz(
      null,
      { tablo: "user", kolon: "totp_secret", satirId: userId },
      user.totpSecret,
    );
    // epochTolerance: saat kayması payı (F1). Aksi halde kod sık reddedilir.
    const result = otpVerifySync({
      token: kod,
      secret,
      epochTolerance: TOTP_EPOCH_TOLERANCE,
    });
    if (!result.valid) {
      throw validation({ kod: "Geçersiz doğrulama kodu" });
    }
    // Kod tek kullanımlık — tolerans penceresi içinde tekrar kabul edilmez (F5).
    await this.markTotpKullanildi(userId, kod);

    // 2FA'yı etkinleştir
    await this.prisma.admin.user.update({
      where: { id: userId },
      data: { ikiFaAktif: true, updatedAt: new Date() },
    });

    // Kurtarma kodlarını oluştur
    const kodlar = await this.generateRecoveryCodes(userId);

    await this.auditService.log({
      action: "core.kullanici.2fa_aktif",
      actorUserId: userId,
      tenantId,
      resourceType: "user",
      resourceId: userId,
    });

    return { kodlar };
  }

  /**
   * POST /me/2fa/recovery
   * Mevcut TOTP kodunu doğrular, kurtarma kodlarını yeniler ve döndürür.
   */
  async regenerateRecoveryCodes(
    userId: string,
    tenantId: string | null,
    faktor: IkinciFaktor,
  ): Promise<{ kodlar: string[] }> {
    const user = await this.prisma.admin.user.findUnique({ where: { id: userId } });
    if (!user) throw notFound("Kullanıcı bulunamadı");
    if (!user.ikiFaAktif) throw forbidden("2FA aktif değil");

    const gecerli = await this.dogrulaIkinciFaktor(userId, faktor);
    if (!gecerli) {
      throw twoFaRequired(
        "Geçersiz doğrulama. TOTP kodu, kurtarma kodu veya e-posta kodu + şifre girin.",
      );
    }

    const kodlar = await this.generateRecoveryCodes(userId);

    await this.auditService.log({
      action: "core.kullanici.2fa_kurtarma_yenile",
      actorUserId: userId,
      tenantId,
      resourceType: "user",
      resourceId: userId,
    });

    return { kodlar };
  }

  /**
   * TOTP kodunu doğrular — diğer servisler (firmalar, trash) kullanır.
   * ±30 sn saat-kayması toleransı (F1); geçerli kod tek-kullanımlık (F5).
   *
   * @param userId - Doğrulama yapılacak kullanıcının ID'si
   * @param kod    - 6 haneli TOTP kodu
   * @returns true = geçerli kod; false = geçersiz veya 2FA aktif değil
   * @throws RATE_LIMITED (429) tavan aşılırsa; TWO_FA_REQUIRED (403) kod replay ise
   */
  async verifyTotp(userId: string, kod: string): Promise<boolean> {
    // Brute-force koruması: 6 haneli kod yalnız 10^6 olasılık; oturumu çalınmış
    // saldırgan denemesin diye per-kullanıcı tavan (F4).
    await this.checkRateLimit(
      `2fa:verify:${userId}`,
      TWOFA_RL_LIMIT,
      TWOFA_RL_WINDOW_SEC,
    );

    const user = await this.prisma.admin.user.findUnique({
      where: { id: userId },
      select: { totpSecret: true, ikiFaAktif: true },
    });

    if (!user || !user.totpSecret || !user.ikiFaAktif) {
      return false;
    }

    let secret: string;
    try {
      secret = await this.crypto.coz(
        null,
        { tablo: "user", kolon: "totp_secret", satirId: userId },
        user.totpSecret,
      );
    } catch {
      this.logger.warn(`TOTP doğrulama şifre çözme hatası: userId=${userId}`);
      return false;
    }

    // epochTolerance: saat kayması payı (F1).
    const valid = otpVerifySync({
      token: kod,
      secret,
      epochTolerance: TOTP_EPOCH_TOLERANCE,
    }).valid;
    if (!valid) return false;

    // Geçerli kod tek kullanımlık — aynı kod ikinci sensitif işlemde kabul edilmez (F5).
    await this.markTotpKullanildi(userId, kod);
    return true;
  }

  /**
   * Kurtarma kodunu tek-kullanımlık doğrular (F2). Cihaz kaybında TOTP yerine
   * geçer. Geçerliyse `usedAt` işaretlenir; aynı kod bir daha kullanılamaz.
   *
   * @param userId - Kullanıcı ID'si
   * @param ham    - Kullanıcının girdiği ham kurtarma kodu (10 hex karakter)
   * @returns true = geçerli ve tüketildi; false = geçersiz/kullanılmış
   */
  async verifyRecoveryCode(userId: string, ham: string): Promise<boolean> {
    // Brute-force koruması — TOTP ile aynı per-kullanıcı tavana tabi (F4).
    await this.checkRateLimit(
      `2fa:verify:${userId}`,
      TWOFA_RL_LIMIT,
      TWOFA_RL_WINDOW_SEC,
    );

    const kod = ham.trim().toUpperCase().replace(/\s+/g, "");
    if (!/^[0-9A-F]{10}$/.test(kod)) return false;

    // generateRecoveryCodes ile aynı hash (SHA-256, upper-hex).
    const codeHash = createHash("sha256").update(kod).digest("hex");

    // Yarış-güvenli tek kullanım: yalnız henüz kullanılmamış eşleşen satırı işaretle.
    const res = await this.prisma.admin.recoveryCode.updateMany({
      where: { userId, codeHash, usedAt: null },
      data: { usedAt: new Date() },
    });
    return res.count === 1;
  }

  /**
   * DELETE /me/2fa
   * İkinci faktör (TOTP / kurtarma kodu / e-posta kodu + şifre) ile kimliği
   * doğrulayıp 2FA'yı kaldırır. Secret temizlenir, tüm kurtarma kodları silinir (F3).
   */
  async disable2FA(
    userId: string,
    tenantId: string | null,
    faktor: IkinciFaktor,
  ): Promise<void> {
    const user = await this.prisma.admin.user.findUnique({ where: { id: userId } });
    if (!user) throw notFound("Kullanıcı bulunamadı");
    if (!user.ikiFaAktif) throw forbidden("2FA aktif değil");

    const gecerli = await this.dogrulaIkinciFaktor(userId, faktor);
    if (!gecerli) {
      throw twoFaRequired(
        "Geçersiz doğrulama. TOTP kodu, kurtarma kodu veya e-posta kodu + şifre girin.",
      );
    }

    // Atomik: 2FA kapat + secret temizle + kurtarma kodlarını sil.
    await this.prisma.admin.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { ikiFaAktif: false, totpSecret: null, updatedAt: new Date() },
      });
      await tx.recoveryCode.deleteMany({ where: { userId } });
    });

    await this.auditService.log({
      action: "core.kullanici.2fa_kaldir",
      actorUserId: userId,
      tenantId,
      resourceType: "user",
      resourceId: userId,
    });
  }

  /**
   * Hassas işlemler için ortak ikinci-faktör doğrulayıcı. Sağlanan girdiye göre:
   * TOTP → kurtarma kodu → (e-posta kodu + şifre) sırasıyla dener.
   * Firma/modül silme ve 2FA kaldır/yenile akışları bunu kullanır.
   */
  async dogrulaIkinciFaktor(
    userId: string,
    faktor: IkinciFaktor,
  ): Promise<boolean> {
    if (faktor.totpKodu) {
      return this.verifyTotp(userId, faktor.totpKodu);
    }
    if (faktor.kurtarmaKodu) {
      return this.verifyRecoveryCode(userId, faktor.kurtarmaKodu);
    }
    if (faktor.epostaKodu && faktor.sifre) {
      return this.verifyEmail2FaCode(userId, faktor.epostaKodu, faktor.sifre);
    }
    return false;
  }

  /**
   * POST /me/2fa/email-code
   * Kullanıcının e-postasına 6 haneli doğrulama kodu gönderir (TOTP alternatifi).
   * Kod Redis'te hash'li + TTL ile saklanır; `verifyEmail2FaCode` ile tüketilir.
   */
  async sendEmail2FaCode(userId: string, tenantId: string | null): Promise<void> {
    await this.checkRateLimit(
      `2fa:email:send:${userId}`,
      EMAIL_CODE_RL_LIMIT,
      EMAIL_CODE_RL_WINDOW_SEC,
    );

    const user = await this.prisma.admin.user.findUnique({
      where: { id: userId },
      select: { eposta: true, ad: true },
    });
    if (!user) throw notFound("Kullanıcı bulunamadı");

    // Kriptografik 6 haneli kod (000000–999999).
    const kod = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const codeHash = createHash("sha256").update(kod).digest("hex");
    await this.redis.set(`2fa:email:${userId}`, codeHash, "EX", EMAIL_CODE_TTL_SEC);

    await this.mailService.enqueue({
      to: user.eposta,
      templateAnahtar: "2fa_dogrulama_kodu",
      variables: {
        ad: user.ad,
        kod,
        dakika: String(Math.round(EMAIL_CODE_TTL_SEC / 60)),
      },
      tenantId: null, // platform kullanıcısı (super_admin) — tenant'a bağlı değil
    });

    await this.auditService.log({
      action: "core.kullanici.2fa_eposta_kod_gonder",
      actorUserId: userId,
      tenantId,
      resourceType: "user",
      resourceId: userId,
    });
  }

  /**
   * E-posta doğrulama kodunu **hesap şifresiyle birlikte** doğrular (tek-kullanım).
   * İkisi de doğruysa true; kod Redis'ten silinir.
   */
  async verifyEmail2FaCode(
    userId: string,
    kod: string,
    sifre: string,
  ): Promise<boolean> {
    // Brute-force koruması — TOTP ile aynı per-kullanıcı tavana tabi (F4).
    await this.checkRateLimit(
      `2fa:verify:${userId}`,
      TWOFA_RL_LIMIT,
      TWOFA_RL_WINDOW_SEC,
    );

    const user = await this.prisma.admin.user.findUnique({
      where: { id: userId },
      select: { sifreHash: true },
    });
    if (!user?.sifreHash) return false;

    // Faktör 1: hesap şifresi
    const sifreOk = await bcrypt.compare(sifre, user.sifreHash);
    if (!sifreOk) return false;

    // Faktör 2: e-postaya gönderilen kod
    const stored = await this.redis.get(`2fa:email:${userId}`);
    if (!stored) return false;
    const codeHash = createHash("sha256").update(kod).digest("hex");
    if (stored !== codeHash) return false;

    await this.redis.del(`2fa:email:${userId}`); // tek kullanım
    return true;
  }

  /* ================================================================ */
  /* Özel yardımcı metodlar                                            */
  /* ================================================================ */

  /**
   * Başarılı bir TOTP kodunun tolerans penceresi içinde tekrar kullanımını
   * engeller (replay koruması, F5). Redis'e atomik SET NX ile yazar; kod zaten
   * işaretliyse TWO_FA_REQUIRED fırlatır.
   */
  private async markTotpKullanildi(userId: string, kod: string): Promise<void> {
    const key = `2fa:used:${userId}:${createHash("sha256").update(kod).digest("hex")}`;
    const ok = await this.redis.set(key, "1", "EX", TOTP_REPLAY_TTL_SEC, "NX");
    if (ok === null) {
      throw twoFaRequired("Bu kod zaten kullanıldı. Lütfen yeni kodu bekleyin.");
    }
  }

  /** Güvenli rastgele token üretir (64 hex karakter = 32 byte). */
  private generateSecureToken(): string {
    return randomBytes(32).toString("hex");
  }

  /** Token'ı SHA-256 ile hashler (DB'de ham token tutulmaz). */
  private hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  /** JWT access token imzalar. Payload: { sub, tenantId, role }. */
  private signAccessToken(user: {
    id: string;
    tenantId: string | null;
    rol: string;
  }): string {
    const payload = {
      sub: user.id,
      tenantId: user.tenantId,
      role: user.rol,
    };
    // ACCESS_TOKEN_TTL hem saniye ("900") hem süre biçimi ("15m", "30d") kabul eder.
    // DİKKAT: parseInt("15m") === 15 → 15 SANİYE olurdu; bu yüzden sayısal değilse
    // string'i olduğu gibi jsonwebtoken'a veririz (o "15m"i doğru yorumlar).
    const rawTtl = process.env.ACCESS_TOKEN_TTL ?? "900";
    const expiresIn = (/^\d+$/.test(rawTtl)
      ? Number(rawTtl)
      : rawTtl) as JwtSignOptions["expiresIn"];
    return this.jwtService.sign(payload, { expiresIn });
  }

  /**
   * Yeni oturum oluşturur; rotating refresh token DB'ye hash'li yazar.
   * @param userForToken — access JWT imzalamak için gerekli kullanıcı verisi
   */
  private async createSession(
    userId: string,
    ip: string | null,
    userAgent: string | null,
    ttlSec: number,
    userForToken?: { id: string; tenantId: string | null; rol: string },
  ): Promise<{ accessToken: string; refreshToken: string; sessionId: string }> {
    const refreshToken = this.generateSecureToken();
    const refreshTokenHash = this.hashToken(refreshToken);
    const expiresAt = new Date(Date.now() + ttlSec * 1000);
    const ipValue = ip && ip.trim() ? ip.trim() : null;

    const session = await this.prisma.admin.session.create({
      data: {
        userId,
        refreshTokenHash,
        userAgent: userAgent ?? null,
        // @db.Inet String? → null geçerlii; Prisma nullable field'ı kabul eder
        ...(ipValue !== null ? { ip: ipValue } : {}),
        sonAktiviteAt: new Date(),
        expiresAt,
      },
    });

    // Token imzalamak için kullanıcı verisi sağlanmamışsa DB'den al
    const tokenUser =
      userForToken ??
      (await this.prisma.admin.user.findUniqueOrThrow({ where: { id: userId } }));

    const accessToken = this.signAccessToken(tokenUser);
    return { accessToken, refreshToken, sessionId: session.id };
  }

  /**
   * Kullanıcının mevcut aktif oturumlarına bakarak "yeni cihaz" mı diye kontrol eder.
   * Hiç oturum yoksa (ilk giriş) false döner.
   */
  private async detectNewDevice(
    userId: string,
    userAgent: string | null,
  ): Promise<boolean> {
    const totalSessions = await this.prisma.admin.session.count({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    });

    if (totalSessions === 0) return false; // İlk giriş — bildirim gönderme

    if (!userAgent) return false; // User-agent yoksa tespit yapılamaz

    const sameAgentCount = await this.prisma.admin.session.count({
      where: { userId, userAgent, revokedAt: null },
    });

    return sameAgentCount === 0;
  }

  /**
   * Rate limit kontrol eder. Aşılırsa 429 RATE_LIMITED fırlatır.
   * Redis INCR + EXPIRE ile pencere bazlı sayaç.
   */
  private async checkRateLimit(
    key: string,
    limit: number,
    windowSec: number,
  ): Promise<void> {
    const count = await this.redis.incr(key);
    if (count === 1) {
      await this.redis.expire(key, windowSec);
    }
    if (count > limit) {
      throw rateLimited(
        `Çok fazla deneme. ${windowSec < 3600 ? windowSec + " saniye" : Math.round(windowSec / 3600) + " saat"} sonra tekrar deneyin.`,
      );
    }
  }

  /**
   * Ardışık başarısız login sayacını artırır.
   * Eşik aşılırsa hesabı kilitler (Redis TTL ile otomatik açılır).
   */
  private async incrementFailureCounter(userId: string): Promise<void> {
    const key = `auth:fail:${userId}`;
    const lockKey = `auth:lock:${userId}`;

    const count = await this.redis.incr(key);
    if (count === 1) {
      await this.redis.expire(key, 60 * 60); // 1 saat içinde sayaç sıfırlanır
    }

    if (count >= LOGIN_FAIL_THRESHOLD) {
      await this.redis.setex(lockKey, LOGIN_LOCK_TTL_SEC, "1");
      this.logger.warn(
        `Hesap kilitlendi (${LOGIN_LOCK_TTL_SEC}s): userId=${userId}`,
      );
    }
  }

  /**
   * 8 adet kurtarma kodu üretir (10 hex karakter her biri), hash'ler ve DB'ye yazar.
   * Önceki kodlar silinir.
   * @returns Ham kodlar (kullanıcıya bir kez gösterilir).
   */
  private async generateRecoveryCodes(userId: string): Promise<string[]> {
    // Önceki kodları sil
    await this.prisma.admin.recoveryCode.deleteMany({ where: { userId } });

    const kodlar: string[] = [];
    const records: { userId: string; codeHash: string }[] = [];

    for (let i = 0; i < 8; i++) {
      const code = randomBytes(5).toString("hex").toUpperCase(); // "A1B2C3D4E5"
      const codeHash = createHash("sha256").update(code).digest("hex");
      kodlar.push(code);
      records.push({ userId, codeHash });
    }

    await this.prisma.admin.recoveryCode.createMany({ data: records });

    return kodlar;
  }

  // TOTP şifreleme artık CryptoService'te (platform kapsamı, tenantId=null) —
  // SECURITY.md §13. Eski gömülü encryptTotp/decryptTotp/getEncKey kaldırıldı;
  // getEncKey'in dev'de sıfır-anahtara düşen anti-pattern'i de temizlendi.

  /** Kullanıcı modelini MeDto formatına çevirir. */
  private toMeDto(user: {
    id: string;
    ad: string;
    eposta: string;
    rol: string;
    tenantId: string | null;
    profilResimUrl: string | null;
    ikiFaAktif: boolean;
  }): {
    id: string;
    ad: string;
    eposta: string;
    rol: string;
    tenantId: string | null;
    profilResimUrl: string | null;
    ikiFaAktif: boolean;
  } {
    return {
      id: user.id,
      ad: user.ad,
      eposta: user.eposta,
      rol: user.rol,
      tenantId: user.tenantId,
      profilResimUrl: user.profilResimUrl,
      ikiFaAktif: user.ikiFaAktif,
    };
  }
}
