/**
 * QrMenuController — kimlik doğrulamalı QR Menü endpointleri (BACKEND.md §5.5).
 *
 * API öneki  : /qr  (MODULE-STANDARD §1.13; AppModule global prefix = /api/v1)
 * Yetki      : JwtAuthGuard + RequireCapGuard; forCurrentTenant() ile RLS.
 * Yanıt      : global ResponseInterceptor tarafından {data} zarfına sarılır.
 */
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Res,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { Response } from "express";
import { memoryStorage } from "multer";

import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RequireCapGuard } from "../../common/guards/require-cap.guard";
import { RequireCap } from "../../common/decorators/require-cap.decorator";
import {
  CurrentUser,
  type CurrentUser as ICurrentUser,
} from "../../common/decorators/current-user.decorator";
import { ClientIp } from "../../common/decorators/client-ip.decorator";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";

import { QrMenuService } from "./qr-menu.service";
import {
  KategoriOlusturSchema,
  KategoriGuncelleSchema,
  type KategoriOlusturDto,
  type KategoriGuncelleDto,
} from "./dto/kategori.dto";
import {
  UrunOlusturSchema,
  UrunGuncelleSchema,
  type UrunOlusturDto,
  type UrunGuncelleDto,
} from "./dto/urun.dto";
import {
  MasaOlusturSchema,
  type MasaOlusturDto,
} from "./dto/masa.dto";
import {
  AyarlarGuncelleSchema,
  type AyarlarGuncelleDto,
  GarsonSesTercihiSchema,
  type GarsonSesTercihiDto,
} from "./dto/ayarlar.dto";

@Controller("qr")
@UseGuards(JwtAuthGuard, RequireCapGuard)
export class QrMenuController {
  constructor(private readonly qrMenuService: QrMenuService) {}

  // ─────────────────────────────────────────────────────────────────────────
  // KATEGORİLER — cap: qr.kategori.yonet
  // ─────────────────────────────────────────────────────────────────────────

  @Get("kategoriler")
  @RequireCap("qr.kategori.yonet")
  listKategoriler(@CurrentUser() user: ICurrentUser) {
    return this.qrMenuService.listKategoriler(user);
  }

  @Get("kategoriler/:id")
  @RequireCap("qr.kategori.yonet")
  getirKategori(
    @Param("id") id: string,
    @CurrentUser() user: ICurrentUser,
  ) {
    return this.qrMenuService.getirKategori(id, user);
  }

  @Post("kategoriler")
  @RequireCap("qr.kategori.yonet")
  @HttpCode(HttpStatus.CREATED)
  olusturKategori(
    @Body(new ZodValidationPipe(KategoriOlusturSchema)) dto: KategoriOlusturDto,
    @CurrentUser() user: ICurrentUser,
    @ClientIp() ip: string,
  ) {
    return this.qrMenuService.olusturKategori(dto, user, ip);
  }

  @Patch("kategoriler/:id")
  @RequireCap("qr.kategori.yonet")
  guncelleKategori(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(KategoriGuncelleSchema)) dto: KategoriGuncelleDto,
    @CurrentUser() user: ICurrentUser,
    @ClientIp() ip: string,
  ) {
    return this.qrMenuService.guncelleKategori(id, dto, user, ip);
  }

  @Delete("kategoriler/:id")
  @RequireCap("qr.kategori.yonet")
  silKategori(
    @Param("id") id: string,
    @CurrentUser() user: ICurrentUser,
    @ClientIp() ip: string,
  ) {
    return this.qrMenuService.silKategori(id, user, ip);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // ÜRÜNLER — cap: qr.urun.olustur | qr.urun.duzenle | qr.urun.sil
  // ─────────────────────────────────────────────────────────────────────────

  @Get("urunler")
  @RequireCap("qr.urun.olustur") // En az bir qr.urun.* gerekiyor
  listUrunler(
    @CurrentUser() user: ICurrentUser,
    @Query("kategoriId") kategoriId?: string,
    @Query("durum") durum?: string,
    @Query("q") q?: string,
  ) {
    return this.qrMenuService.listUrunler(user, { kategoriId, durum, q });
  }

  @Get("urunler/:id")
  @RequireCap("qr.urun.olustur")
  getirUrun(
    @Param("id") id: string,
    @CurrentUser() user: ICurrentUser,
  ) {
    return this.qrMenuService.getirUrun(id, user);
  }

  @Post("urunler")
  @RequireCap("qr.urun.olustur")
  @HttpCode(HttpStatus.CREATED)
  olusturUrun(
    @Body(new ZodValidationPipe(UrunOlusturSchema)) dto: UrunOlusturDto,
    @CurrentUser() user: ICurrentUser,
    @ClientIp() ip: string,
  ) {
    return this.qrMenuService.olusturUrun(dto, user, ip);
  }

  @Patch("urunler/:id")
  @RequireCap("qr.urun.duzenle")
  guncelleUrun(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(UrunGuncelleSchema)) dto: UrunGuncelleDto,
    @CurrentUser() user: ICurrentUser,
    @ClientIp() ip: string,
  ) {
    return this.qrMenuService.guncelleUrun(id, dto, user, ip);
  }

  /** Ürün görseli yükleme — R2 public bucket (SCHEMA.md §4.2: gorsel_url). */
  @Post("urunler/:id/gorsel")
  @RequireCap("qr.urun.duzenle")
  @UseInterceptors(
    FileInterceptor("gorsel", {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
    }),
  )
  gorselYukle(
    @Param("id") id: string,
    @UploadedFile()
    file: { buffer: Buffer; originalname: string; mimetype: string },
    @CurrentUser() user: ICurrentUser,
    @ClientIp() ip: string,
  ) {
    return this.qrMenuService.gorselYukle(id, file, user, ip);
  }

  @Delete("urunler/:id")
  @RequireCap("qr.urun.sil")
  silUrun(
    @Param("id") id: string,
    @CurrentUser() user: ICurrentUser,
    @ClientIp() ip: string,
  ) {
    return this.qrMenuService.silUrun(id, user, ip);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // MASALAR — cap: qr.masa.yonet; QR üretimi: GET /qr/masalar/:id/qr
  // ─────────────────────────────────────────────────────────────────────────

  @Get("masalar")
  @RequireCap("qr.masa.yonet")
  listMasalar(@CurrentUser() user: ICurrentUser) {
    return this.qrMenuService.listMasalar(user);
  }

  @Get("masalar/:id")
  @RequireCap("qr.masa.yonet")
  getirMasa(
    @Param("id") id: string,
    @CurrentUser() user: ICurrentUser,
  ) {
    return this.qrMenuService.getirMasa(id, user);
  }

  @Post("masalar")
  @RequireCap("qr.masa.yonet")
  @HttpCode(HttpStatus.CREATED)
  olusturMasa(
    @Body(new ZodValidationPipe(MasaOlusturSchema)) dto: MasaOlusturDto,
    @CurrentUser() user: ICurrentUser,
    @ClientIp() ip: string,
  ) {
    return this.qrMenuService.olusturMasa(dto, user, ip);
  }

  @Delete("masalar/:id")
  @RequireCap("qr.masa.yonet")
  silMasa(
    @Param("id") id: string,
    @CurrentUser() user: ICurrentUser,
    @ClientIp() ip: string,
  ) {
    return this.qrMenuService.silMasa(id, user, ip);
  }

  /**
   * QR kod PNG indir — `qrcode` paketi ile URL → PNG buffer.
   * @Res() ile binary response; global interceptor devre dışı bu endpoint'te.
   */
  @Get("masalar/:id/qr")
  @RequireCap("qr.masa.yonet")
  async qrKodIndir(
    @Param("id") id: string,
    @CurrentUser() user: ICurrentUser,
    @Res() res: Response,
  ): Promise<void> {
    const buffer = await this.qrMenuService.qrKodPng(id, user);
    res.set({
      "Content-Type": "image/png",
      "Content-Disposition": `attachment; filename="masa-qr-${id}.png"`,
    });
    res.send(buffer);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // GARSON ÇAĞRI — cap: qr.garson_cagri.yonet (iç-özellik entitlement)
  // ─────────────────────────────────────────────────────────────────────────

  @Get("garson-cagri")
  @RequireCap("qr.garson_cagri.yonet")
  listGarsonCagri(
    @CurrentUser() user: ICurrentUser,
    @Query("sadeceBekleyen") sadeceBekleyen?: string,
  ) {
    return this.qrMenuService.listGarsonCagri(
      user,
      sadeceBekleyen === "true",
    );
  }

  @Patch("garson-cagri/:id/ilgilenildi")
  @RequireCap("qr.garson_cagri.yonet")
  ilgilenildi(
    @Param("id") id: string,
    @CurrentUser() user: ICurrentUser,
    @ClientIp() ip: string,
  ) {
    return this.qrMenuService.ilgilenildi(id, user, ip);
  }

  /**
   * Garson çağrı sesi — 2. katman (hesap bazlı tercih). qr.ayarlar.yonet DEĞİL,
   * qr.garson_cagri.yonet gerektirir: garson panelini kullanan kişi firma
   * ayarlarını yönetme yetkisine sahip olmayabilir.
   */
  @Get("garson-cagri/ses-ayarlari")
  @RequireCap("qr.garson_cagri.yonet")
  getirGarsonSesAyarlari(@CurrentUser() user: ICurrentUser) {
    return this.qrMenuService.getirGarsonSesAyarlari(user);
  }

  @Patch("garson-cagri/ses-ayarlari")
  @RequireCap("qr.garson_cagri.yonet")
  guncelleGarsonSesTercihi(
    @Body(new ZodValidationPipe(GarsonSesTercihiSchema)) dto: GarsonSesTercihiDto,
    @CurrentUser() user: ICurrentUser,
    @ClientIp() ip: string,
  ) {
    return this.qrMenuService.guncelleGarsonSesTercihi(dto, user, ip);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // AYARLAR — cap: qr.ayarlar.yonet
  // ─────────────────────────────────────────────────────────────────────────

  @Get("ayarlar")
  @RequireCap("qr.ayarlar.yonet")
  getirAyarlar(@CurrentUser() user: ICurrentUser) {
    return this.qrMenuService.getirAyarlar(user);
  }

  @Patch("ayarlar")
  @RequireCap("qr.ayarlar.yonet")
  guncelleAyarlar(
    @Body(new ZodValidationPipe(AyarlarGuncelleSchema)) dto: AyarlarGuncelleDto,
    @CurrentUser() user: ICurrentUser,
    @ClientIp() ip: string,
  ) {
    return this.qrMenuService.guncelleAyarlar(dto, user, ip);
  }
}
