/**
 * KullanicilarController — tenant_admin çalışan yönetimi (BACKEND.md §5.5).
 * Base path: /kullanicilar (api/v1 prefix global olarak uygulanır).
 *
 * Tüm endpoint'ler JwtAuthGuard + RolesGuard(@Roles('tenant_admin')) korumalı.
 * forCurrentTenant() bağlamı AuthContextMiddleware tarafından AsyncLocalStorage'a set edilir.
 */
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Put,
  Body,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { z } from "zod";

import { KullanicilarService } from "./kullanicilar.service";
import { JwtAuthGuard } from "../../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../../common/guards/roles.guard";
import { Roles } from "../../../common/decorators/roles.decorator";
import { CurrentUser } from "../../../common/decorators/current-user.decorator";
import type { CurrentUser as CurrentUserType } from "../../../common/decorators/current-user.decorator";
import { ClientIp } from "../../../common/decorators/client-ip.decorator";
import { ZodValidationPipe } from "../../../common/pipes/zod-validation.pipe";

/* ------------------------------------------------------------------ */
/* Zod Şemaları (istek gövdesi doğrulama)                               */
/* ------------------------------------------------------------------ */

const CreateKullaniciSchema = z.object({
  ad: z.string().min(1, "Ad boş olamaz").max(100, "Ad en fazla 100 karakter olabilir"),
  eposta: z.string().email("Geçerli bir e-posta adresi girin"),
});
type CreateKullaniciDto = z.infer<typeof CreateKullaniciSchema>;

const UpdateKullaniciSchema = z.object({
  ad: z
    .string()
    .min(1, "Ad boş olamaz")
    .max(100, "Ad en fazla 100 karakter olabilir")
    .optional(),
});
type UpdateKullaniciDto = z.infer<typeof UpdateKullaniciSchema>;

const UpdateKullaniciGrantsSchema = z.object({
  capabilityKeys: z
    .array(z.string().min(1, "Capability key boş olamaz"))
    .default([]),
});
type UpdateKullaniciGrantsDto = z.infer<typeof UpdateKullaniciGrantsSchema>;

/* ------------------------------------------------------------------ */
/* Controller                                                           */
/* ------------------------------------------------------------------ */

@Controller("kullanicilar")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("tenant_admin")
export class KullanicilarController {
  constructor(private readonly kullanicilarService: KullanicilarService) {}

  /** GET /kullanicilar — firmanın tüm aktif kullanıcılarını listele */
  @Get()
  listele(@CurrentUser() user: CurrentUserType) {
    return this.kullanicilarService.listele(user);
  }

  /**
   * POST /kullanicilar — yeni çalışan oluştur.
   * Yanıt: { kurulumLinki, expiresAt } — link elle kullanıcıya iletilir (mail yok, prd.md).
   */
  @Post()
  olustur(
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string,
    @Body(new ZodValidationPipe(CreateKullaniciSchema)) dto: CreateKullaniciDto,
  ) {
    return this.kullanicilarService.olustur(user, dto, ip);
  }

  /**
   * GET /kullanicilar/firma-entitlements — firmanın ham entitlement listesi
   * (grant atama ekranı için). NOT: ":id" route'undan ÖNCE tanımlanmalı;
   * aksi halde Nest bunu route param olarak yakalar.
   */
  @Get("firma-entitlements")
  firmaEntitlements(@CurrentUser() user: CurrentUserType) {
    return this.kullanicilarService.firmaEntitlements(user);
  }

  /** GET /kullanicilar/:id */
  @Get(":id")
  getir(@CurrentUser() user: CurrentUserType, @Param("id") id: string) {
    return this.kullanicilarService.getir(user, id);
  }

  /** PATCH /kullanicilar/:id */
  @Patch(":id")
  guncelle(
    @CurrentUser() user: CurrentUserType,
    @Param("id") id: string,
    @ClientIp() ip: string,
    @Body(new ZodValidationPipe(UpdateKullaniciSchema)) dto: UpdateKullaniciDto,
  ) {
    return this.kullanicilarService.guncelle(user, id, dto, ip);
  }

  /**
   * DELETE /kullanicilar/:id — soft delete (deleted_at = now()).
   * Hard delete yok; 30 gün çöp kutusu job (prd.md Soft delete).
   */
  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  async sil(
    @CurrentUser() user: CurrentUserType,
    @Param("id") id: string,
    @ClientIp() ip: string,
  ): Promise<void> {
    await this.kullanicilarService.sil(user, id, ip);
  }

  /** GET /kullanicilar/:id/grants — kullanıcının mevcut grant'larını döndür */
  @Get(":id/grants")
  getirGrants(
    @CurrentUser() user: CurrentUserType,
    @Param("id") id: string,
  ) {
    return this.kullanicilarService.getirGrants(user, id);
  }

  /**
   * PUT /kullanicilar/:id/grants — grant set'ini yeniden yaz.
   * KURAL: capabilityKeys YALNIZCA firmanın entitlement'ı kapsamında olabilir.
   * Kapsam dışı capability → 403 FORBIDDEN (SCHEMA.md §2.4, prd.md İki Katmanlı Yetki).
   */
  @Put(":id/grants")
  guncelleGrants(
    @CurrentUser() user: CurrentUserType,
    @Param("id") id: string,
    @ClientIp() ip: string,
    @Body(new ZodValidationPipe(UpdateKullaniciGrantsSchema))
    dto: UpdateKullaniciGrantsDto,
  ) {
    return this.kullanicilarService.guncelleGrants(user, id, dto, ip);
  }
}
