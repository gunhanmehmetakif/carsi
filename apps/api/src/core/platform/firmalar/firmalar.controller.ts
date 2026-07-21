/**
 * FirmalarController — platform_admin firma yaşam döngüsü (BACKEND.md §5.5).
 *
 * Tüm endpoint'ler @Roles('platform_admin') + JwtAuthGuard + RolesGuard koruma altında.
 *
 * Route sırası (NestJS spesifikliği):
 *   GET  slug-kontrol  →  önce (literal; :id çakışmasın)
 *   GET  :id           →  sonra
 *
 * Yanıt: düz obje/dizi döndürülür; ResponseInterceptor {data, meta?} zarfına sarar.
 */
import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { JwtAuthGuard } from "../../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../../common/guards/roles.guard";
import { Roles } from "../../../common/decorators/roles.decorator";
import {
  CurrentUser as CurrentUserDecorator,
} from "../../../common/decorators/current-user.decorator";
import type { CurrentUser } from "../../../common/decorators/current-user.decorator";
import { ClientIp } from "../../../common/decorators/client-ip.decorator";
import { ZodValidationPipe } from "../../../common/pipes/zod-validation.pipe";
import {
  CreateFirmaSchema,
  UpdateFirmaSchema,
  FirmaSilSchema,
  UpdateEntitlementsSchema,
  ModulKaldirSchema,
  ModulAyarGuncelleSchema,
  ModulGunlukQuerySchema,
  ModulRaporQuerySchema,
  ModulApiOriginlerSchema,
  CreateFirmaKullaniciSchema,
  ListeFirmaQuerySchema,
  ListeKullaniciQuerySchema,
} from "./dto/firmalar.zod";
import type {
  CreateFirmaDto,
  UpdateFirmaDto,
  FirmaSilDto,
  UpdateEntitlementsDto,
  ModulKaldirDto,
  ModulAyarGuncelleDto,
  ModulGunlukQueryDto,
  ModulRaporQueryDto,
  ModulApiOriginlerDto,
  CreateFirmaKullaniciDto,
  ListeFirmaQueryDto,
  ListeKullaniciQueryDto,
} from "./dto/firmalar.zod";
import { FirmalarService } from "./firmalar.service";
import { FirmaModulRaporService } from "./firma-modul-rapor.service";
import { FirmaModulApiService } from "./firma-modul-api.service";

@Controller("firmalar")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("platform_admin")
export class FirmalarController {
  constructor(
    private readonly firmalarService: FirmalarService,
    private readonly raporService: FirmaModulRaporService,
    private readonly apiService: FirmaModulApiService,
  ) {}

  // ========================================================================
  // GET /firmalar — sayfalı liste
  // ========================================================================

  @Get()
  async liste(
    @Query(new ZodValidationPipe(ListeFirmaQuerySchema)) query: ListeFirmaQueryDto,
  ) {
    const { items, meta } = await this.firmalarService.liste(query);
    return { data: items, meta };
  }

  // ========================================================================
  // GET /firmalar/slug-kontrol?slug=
  // DIKKAT: Bu route :id'den ÖNCE tanımlanmali; aksi hâlde "slug-kontrol"
  // string'i :id parametresine yakalanır.
  // ========================================================================

  @Get("slug-kontrol")
  async slugKontrol(@Query("slug") slug: string) {
    const sonuc = await this.firmalarService.slugKontrol(slug ?? "");
    return { data: sonuc };
  }

  // ========================================================================
  // POST /firmalar — oluştur
  // ========================================================================

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async olustur(
    @Body(new ZodValidationPipe(CreateFirmaSchema)) dto: CreateFirmaDto,
    @CurrentUserDecorator() user: CurrentUser,
    @ClientIp() ip: string,
  ) {
    const firma = await this.firmalarService.olustur(dto, user.userId, ip);
    return { data: firma };
  }

  // ========================================================================
  // GET /firmalar/:id — detay
  // ========================================================================

  @Get(":id")
  async detay(@Param("id") id: string) {
    const firma = await this.firmalarService.detay(id);
    return { data: firma };
  }

  // ========================================================================
  // PATCH /firmalar/:id — güncelle (slug immutable)
  // ========================================================================

  @Patch(":id")
  async guncelle(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(UpdateFirmaSchema)) dto: UpdateFirmaDto,
    @CurrentUserDecorator() user: CurrentUser,
    @ClientIp() ip: string,
  ) {
    const firma = await this.firmalarService.guncelle(id, dto, user.userId, ip);
    return { data: firma };
  }

  // ========================================================================
  // DELETE /firmalar/:id — yıkıcı silme (2FA + ad onayı)
  // ========================================================================

  @Delete(":id")
  @HttpCode(HttpStatus.OK)
  async sil(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(FirmaSilSchema)) dto: FirmaSilDto,
    @CurrentUserDecorator() user: CurrentUser,
    @ClientIp() ip: string,
  ) {
    await this.firmalarService.sil(id, dto, user.userId, ip);
    return { data: { mesaj: "Firma çöp kutusuna taşındı. 30 gün içinde geri yüklenebilir." } };
  }

  // ========================================================================
  // GET /firmalar/:id/entitlements
  // ========================================================================

  @Get(":id/entitlements")
  async getEntitlements(@Param("id") id: string) {
    const sonuc = await this.firmalarService.getEntitlements(id);
    return { data: sonuc };
  }

  // ========================================================================
  // PUT /firmalar/:id/entitlements — tam set (capability_key listesi replace)
  // ========================================================================

  @Put(":id/entitlements")
  async setEntitlements(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(UpdateEntitlementsSchema)) dto: UpdateEntitlementsDto,
    @CurrentUserDecorator() user: CurrentUser,
    @ClientIp() ip: string,
  ) {
    const sonuc = await this.firmalarService.setEntitlements(id, dto, user.userId, ip);
    return { data: sonuc };
  }

  // ========================================================================
  // POST /firmalar/:id/moduller/:mid/kaldir — 3 mod (purge/dondur/gizle)
  // ========================================================================

  @Post(":id/moduller/:mid/kaldir")
  @HttpCode(HttpStatus.OK)
  async modulKaldir(
    @Param("id") id: string,
    @Param("mid") mid: string,
    @Body(new ZodValidationPipe(ModulKaldirSchema)) dto: ModulKaldirDto,
    @CurrentUserDecorator() user: CurrentUser,
    @ClientIp() ip: string,
  ) {
    const sonuc = await this.firmalarService.modulKaldir(id, mid, dto, user.userId, ip);
    return { data: sonuc };
  }

  // ========================================================================
  // GET /firmalar/:id/moduller/:mid/ayarlar (MODULE-STANDARD "Modül Ayar Şeması")
  // ========================================================================

  @Get(":id/moduller/:mid/ayarlar")
  async getModulAyarlari(@Param("id") id: string, @Param("mid") mid: string) {
    const sonuc = await this.firmalarService.getModulAyarlari(id, mid);
    return { data: sonuc };
  }

  // ========================================================================
  // PUT /firmalar/:id/moduller/:mid/ayarlar
  // ========================================================================

  @Put(":id/moduller/:mid/ayarlar")
  async setModulAyarlari(
    @Param("id") id: string,
    @Param("mid") mid: string,
    @Body(new ZodValidationPipe(ModulAyarGuncelleSchema)) dto: ModulAyarGuncelleDto,
    @CurrentUserDecorator() user: CurrentUser,
    @ClientIp() ip: string,
  ) {
    const sonuc = await this.firmalarService.setModulAyarlari(id, mid, dto, user.userId, ip);
    return { data: sonuc };
  }

  // ========================================================================
  // GET /firmalar/:id/moduller/:mid/gunluk (MODULE-STANDARD §1.16 — jenerik)
  // ========================================================================

  @Get(":id/moduller/:mid/gunluk")
  async modulGunluk(
    @Param("id") id: string,
    @Param("mid") mid: string,
    @Query(new ZodValidationPipe(ModulGunlukQuerySchema)) query: ModulGunlukQueryDto,
  ) {
    const sonuc = await this.raporService.firmaModulGunluk(id, mid, query.page, query.limit);
    return { data: sonuc.data, meta: sonuc.meta };
  }

  // ========================================================================
  // GET /firmalar/:id/moduller/:mid/rapor?aralik= (MODULE-STANDARD §1.16 — jenerik)
  // ========================================================================

  @Get(":id/moduller/:mid/rapor")
  async modulRapor(
    @Param("id") id: string,
    @Param("mid") mid: string,
    @Query(new ZodValidationPipe(ModulRaporQuerySchema)) query: ModulRaporQueryDto,
  ) {
    const sonuc = await this.raporService.firmaModulRapor(id, mid, query.aralik);
    return { data: sonuc };
  }

  // ========================================================================
  // GET /firmalar/:id/moduller/:mid/kpi (MODULE-STANDARD §1.16 — opsiyonel domain KPI)
  // ========================================================================

  @Get(":id/moduller/:mid/kpi")
  async modulKpi(
    @Param("id") id: string,
    @Param("mid") mid: string,
    @CurrentUserDecorator() user: CurrentUser,
  ) {
    const kpiler = await this.raporService.firmaModulKpi(id, mid, user.userId);
    return { data: { kpiler } };
  }

  // ========================================================================
  // GET /firmalar/:id/moduller/:mid/api (MODULE-STANDARD §1.19 — Modül Dış
  // API'leri). Modülün dış API'si yoksa boş dizi (hata değil).
  // ========================================================================

  @Get(":id/moduller/:mid/api")
  async modulApiListesi(
    @Param("id") id: string,
    @Param("mid") mid: string,
    @CurrentUserDecorator() user: CurrentUser,
  ) {
    const sonuc = await this.apiService.apiListesi(id, mid, user.userId);
    return { data: sonuc };
  }

  // ========================================================================
  // POST /firmalar/:id/moduller/:mid/api/:apiId/uret — ham anahtar BİR KEZ
  // ========================================================================

  @Post(":id/moduller/:mid/api/:apiId/uret")
  @HttpCode(HttpStatus.CREATED)
  async modulApiUret(
    @Param("id") id: string,
    @Param("mid") mid: string,
    @Param("apiId") apiId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @ClientIp() ip: string,
  ) {
    const sonuc = await this.apiService.uret(id, mid, apiId, user.userId, ip);
    return { data: sonuc };
  }

  // ========================================================================
  // POST /firmalar/:id/moduller/:mid/api/:apiId/yenile
  // ========================================================================

  @Post(":id/moduller/:mid/api/:apiId/yenile")
  @HttpCode(HttpStatus.OK)
  async modulApiYenile(
    @Param("id") id: string,
    @Param("mid") mid: string,
    @Param("apiId") apiId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @ClientIp() ip: string,
  ) {
    const sonuc = await this.apiService.yenile(id, mid, apiId, user.userId, ip);
    return { data: sonuc };
  }

  // ========================================================================
  // DELETE /firmalar/:id/moduller/:mid/api/:apiId — iptal
  // ========================================================================

  @Delete(":id/moduller/:mid/api/:apiId")
  @HttpCode(HttpStatus.OK)
  async modulApiIptal(
    @Param("id") id: string,
    @Param("mid") mid: string,
    @Param("apiId") apiId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @ClientIp() ip: string,
  ) {
    const sonuc = await this.apiService.iptal(id, mid, apiId, user.userId, ip);
    return { data: sonuc };
  }

  // ========================================================================
  // PUT /firmalar/:id/moduller/:mid/api/:apiId/originler
  // ========================================================================

  @Put(":id/moduller/:mid/api/:apiId/originler")
  async modulApiOriginlerGuncelle(
    @Param("id") id: string,
    @Param("mid") mid: string,
    @Param("apiId") apiId: string,
    @Body(new ZodValidationPipe(ModulApiOriginlerSchema)) dto: ModulApiOriginlerDto,
    @CurrentUserDecorator() user: CurrentUser,
    @ClientIp() ip: string,
  ) {
    const sonuc = await this.apiService.originlerGuncelle(
      id,
      mid,
      apiId,
      dto.izinliOriginler,
      user.userId,
      ip,
    );
    return { data: sonuc };
  }

  // ========================================================================
  // GET /firmalar/:id/kullanicilar — firma kullanıcıları listesi
  // ========================================================================

  @Get(":id/kullanicilar")
  async getKullanicilar(
    @Param("id") id: string,
    @Query(new ZodValidationPipe(ListeKullaniciQuerySchema)) query: ListeKullaniciQueryDto,
  ) {
    const { items, meta } = await this.firmalarService.getKullanicilar(id, query);
    return { data: items, meta };
  }

  // ========================================================================
  // POST /firmalar/:id/kullanicilar — firma_admin oluştur + davet linki
  // ========================================================================

  @Post(":id/kullanicilar")
  @HttpCode(HttpStatus.CREATED)
  async olusturKullanici(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(CreateFirmaKullaniciSchema)) dto: CreateFirmaKullaniciDto,
    @CurrentUserDecorator() user: CurrentUser,
    @ClientIp() ip: string,
  ) {
    const sonuc = await this.firmalarService.olusturKullanici(id, dto, user.userId, ip);
    return { data: sonuc };
  }

  // ========================================================================
  // POST /firmalar/:id/kullanicilar/:userId/davet-yenile — kurulum linki yenile
  // ========================================================================

  @Post(":id/kullanicilar/:userId/davet-yenile")
  @HttpCode(HttpStatus.OK)
  async davetYenileKullanici(
    @Param("id") id: string,
    @Param("userId") userId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @ClientIp() ip: string,
  ) {
    const sonuc = await this.firmalarService.davetYenileKullanici(
      id,
      userId,
      user.userId,
      ip,
    );
    return { data: sonuc };
  }

  // ========================================================================
  // DELETE /firmalar/:id/kullanicilar/:userId — firma kullanıcısı soft-delete
  // ========================================================================

  @Delete(":id/kullanicilar/:userId")
  @HttpCode(HttpStatus.NO_CONTENT)
  async silKullanici(
    @Param("id") id: string,
    @Param("userId") userId: string,
    @CurrentUserDecorator() user: CurrentUser,
    @ClientIp() ip: string,
  ): Promise<void> {
    await this.firmalarService.silKullanici(id, userId, user.userId, ip);
  }

  // ========================================================================
  // POST /firmalar/:id/logo — firma logosu yükle (R2 public, prd.md Dosya Depolama)
  // multipart/form-data alan adı: "logo"; yalnız image/png|jpeg|webp|svg+xml, ≤2MB.
  // ========================================================================

  @Post(":id/logo")
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor("logo", {
      limits: { fileSize: 2 * 1024 * 1024 },
    }),
  )
  async logoYukle(
    @Param("id") id: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUserDecorator() user: CurrentUser,
    @ClientIp() ip: string,
  ) {
    const sonuc = await this.firmalarService.logoYukle(id, file, user.userId, ip);
    return { data: sonuc };
  }
}
