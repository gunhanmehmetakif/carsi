/**
 * RandevuController — R1 "Ayarlar & Hub" panel endpoint'leri (PRD "API Sözleşmesi").
 *
 * API öneki: /randevu (MODULE-STANDARD §1.13). Randevu CRUD (oluştur/düzenle/iptal/
 * onayla/reddet/tamamla/gelmedi), KVKK uçları ve public API (`/public/randevu/*`)
 * R2→R4'te eklenir. Guard zinciri (duyuru/qr-menu emsali + `prd-kvkk.md` K0):
 *   @UseGuards(JwtAuthGuard, TenantOnlyGuard, RequireCapGuard) + method-level @RequireCap(…).
 *
 * `TenantOnlyGuard`: `platform_admin` capability kapısını geçer ama tenant bağlamı
 * taşımaz; eskiden servis katmanında fail-closed 500 alıyordu (denetim bulgusu B13).
 * Artık sınır açıkça **403 TENANT_BAGLAMI_YOK** olarak ifade edilir.
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { TenantOnlyGuard } from "../../common/guards/tenant-only.guard";
import { RequireCapGuard } from "../../common/guards/require-cap.guard";
import { RequireCap } from "../../common/decorators/require-cap.decorator";
import { CurrentUser, type CurrentUser as CurrentUserType } from "../../common/decorators/current-user.decorator";
import { ClientIp } from "../../common/decorators/client-ip.decorator";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { RandevuService } from "./randevu.service";
import {
  PatchRandevuAyarSchema,
  PutCalismaSaatleriSchema,
  CreateTatilSchema,
  TakvimQuerySchema,
  GunQuerySchema,
  type PatchRandevuAyarDto,
  type PutCalismaSaatleriDto,
  type CreateTatilDto,
  type TakvimQuery,
  type GunQuery,
} from "./dto/randevu-ayarlar.dto";
import {
  CreateSebepSchema,
  UpdateSebepSchema,
  UpsertSebepCeviriSchema,
  ListeSebepCeviriQuerySchema,
  type CreateSebepDto,
  type UpdateSebepDto,
  type UpsertSebepCeviriDto,
  type ListeSebepCeviriQuery,
} from "./dto/randevu-sebep.dto";
import {
  CreateCalisanSchema,
  UpdateCalisanSchema,
  type CreateCalisanDto,
  type UpdateCalisanDto,
} from "./dto/randevu-calisan.dto";
import {
  CreateEtiketSchema,
  UpdateEtiketSchema,
  type CreateEtiketDto,
  type UpdateEtiketDto,
} from "./dto/randevu-etiket.dto";
import { CreateDilSchema, type CreateDilDto } from "./dto/randevu-dil.dto";
import {
  CreateYetkiliTelefonSchema,
  UpdateYetkiliTelefonSchema,
  type CreateYetkiliTelefonDto,
  type UpdateYetkiliTelefonDto,
} from "./dto/randevu-yetkili-telefon.dto";
import {
  CreateRandevuSchema,
  UpdateRandevuSchema,
  ReddetRandevuSchema,
  TamamlaRandevuSchema,
  GelmediRandevuSchema,
  ListeRandevuQuerySchema,
  TalepRandevuQuerySchema,
  type CreateRandevuDto,
  type UpdateRandevuDto,
  type ReddetRandevuDto,
  type TamamlaRandevuDto,
  type GelmediRandevuDto,
  type ListeRandevuQuery,
  type TalepRandevuQuery,
} from "./dto/randevu.dto";
import {
  KvkkQuerySchema,
  CreateKvkkMetinSchema,
  type KvkkQuery,
  type CreateKvkkMetinDto,
} from "./dto/randevu-kvkk.dto";
import {
  RaporOzetQuerySchema,
  RaporDetayQuerySchema,
  type RaporOzetQuery,
  type RaporDetayQuery,
} from "./dto/randevu-rapor.dto";

@Controller("randevu")
@UseGuards(JwtAuthGuard, TenantOnlyGuard, RequireCapGuard)
export class RandevuController {
  constructor(private readonly randevuService: RandevuService) {}

  // ===========================================================================
  // Hub + Takvim
  // ===========================================================================

  @Get("ozet")
  @RequireCap("randevu.takvim.goruntule")
  async ozet(@CurrentUser() user: CurrentUserType) {
    return { data: await this.randevuService.ozet(user) };
  }

  @Get("takvim")
  @RequireCap("randevu.takvim.goruntule")
  async takvim(
    @Query(new ZodValidationPipe(TakvimQuerySchema)) query: TakvimQuery,
    @CurrentUser() user: CurrentUserType,
  ) {
    return { data: await this.randevuService.takvim(user, query.ay) };
  }

  @Get("gun")
  @RequireCap("randevu.takvim.goruntule")
  async gun(
    @Query(new ZodValidationPipe(GunQuerySchema)) query: GunQuery,
    @CurrentUser() user: CurrentUserType,
  ) {
    return { data: await this.randevuService.gun(user, query.tarih) };
  }

  // ===========================================================================
  // Sebepler (GET herkes; yazma yalnız ayarlar.yonet)
  // ===========================================================================

  @Get("sebepler")
  @RequireCap("randevu.takvim.goruntule")
  async sebeplerListele(@CurrentUser() user: CurrentUserType) {
    return { data: await this.randevuService.sebeplerGetir(user) };
  }

  @Post("sebepler")
  @RequireCap("randevu.ayarlar.yonet")
  async sebepOlustur(
    @Body(new ZodValidationPipe(CreateSebepSchema)) dto: CreateSebepDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.sebepOlustur(dto, user, ip);
  }

  @Patch("sebepler/:id")
  @RequireCap("randevu.ayarlar.yonet")
  async sebepGuncelle(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateSebepSchema)) dto: UpdateSebepDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.sebepGuncelle(id, dto, user, ip);
  }

  @Delete("sebepler/:id")
  @RequireCap("randevu.ayarlar.yonet")
  async sebepSil(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.sebepSil(id, user, ip);
  }

  // ===========================================================================
  // Ayarlar — genel
  // ===========================================================================

  @Get("ayarlar")
  @RequireCap("randevu.ayarlar.yonet")
  async ayarGetir(@CurrentUser() user: CurrentUserType) {
    return { data: await this.randevuService.ayarGetir(user) };
  }

  @Patch("ayarlar")
  @RequireCap("randevu.ayarlar.yonet")
  async ayarGuncelle(
    @Body(new ZodValidationPipe(PatchRandevuAyarSchema)) dto: PatchRandevuAyarDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.ayarGuncelle(dto, user, ip);
  }

  // ===========================================================================
  // Ayarlar — çalışma saatleri
  // ===========================================================================

  @Get("ayarlar/calisma-saatleri")
  @RequireCap("randevu.ayarlar.yonet")
  async calismaSaatleriGetir(@CurrentUser() user: CurrentUserType) {
    return { data: await this.randevuService.calismaSaatleriGetir(user) };
  }

  @Put("ayarlar/calisma-saatleri")
  @RequireCap("randevu.ayarlar.yonet")
  async calismaSaatleriGuncelle(
    @Body(new ZodValidationPipe(PutCalismaSaatleriSchema)) dto: PutCalismaSaatleriDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return { data: await this.randevuService.calismaSaatleriGuncelle(dto, user, ip) };
  }

  // ===========================================================================
  // Ayarlar — tatiller
  // ===========================================================================

  @Get("ayarlar/tatiller")
  @RequireCap("randevu.ayarlar.yonet")
  async tatillerGetir(@CurrentUser() user: CurrentUserType) {
    return { data: await this.randevuService.tatillerGetir(user) };
  }

  @Post("ayarlar/tatiller")
  @RequireCap("randevu.ayarlar.yonet")
  async tatilOlustur(
    @Body(new ZodValidationPipe(CreateTatilSchema)) dto: CreateTatilDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.tatilOlustur(dto, user, ip);
  }

  @Delete("ayarlar/tatiller/:id")
  @RequireCap("randevu.ayarlar.yonet")
  async tatilSil(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.tatilSil(id, user, ip);
  }

  // ===========================================================================
  // Ayarlar — sebep çevirileri
  // ===========================================================================

  @Get("ayarlar/sebep-ceviriler")
  @RequireCap("randevu.ayarlar.yonet")
  async sebepCevirileriGetir(
    @Query(new ZodValidationPipe(ListeSebepCeviriQuerySchema)) query: ListeSebepCeviriQuery,
    @CurrentUser() user: CurrentUserType,
  ) {
    return { data: await this.randevuService.sebepCevirileriGetir(query.sebepId, user) };
  }

  @Post("ayarlar/sebep-ceviriler")
  @RequireCap("randevu.ayarlar.yonet")
  async sebepCeviriUpsert(
    @Body(new ZodValidationPipe(UpsertSebepCeviriSchema)) dto: UpsertSebepCeviriDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.sebepCeviriUpsert(dto, user, ip);
  }

  // ===========================================================================
  // Ayarlar — çalışanlar
  // ===========================================================================

  @Get("ayarlar/calisanlar")
  @RequireCap("randevu.ayarlar.yonet")
  async calisanlarGetir(@CurrentUser() user: CurrentUserType) {
    return { data: await this.randevuService.calisanlarGetir(user) };
  }

  @Post("ayarlar/calisanlar")
  @RequireCap("randevu.ayarlar.yonet")
  async calisanOlustur(
    @Body(new ZodValidationPipe(CreateCalisanSchema)) dto: CreateCalisanDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.calisanOlustur(dto, user, ip);
  }

  @Patch("ayarlar/calisanlar/:id")
  @RequireCap("randevu.ayarlar.yonet")
  async calisanGuncelle(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateCalisanSchema)) dto: UpdateCalisanDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.calisanGuncelle(id, dto, user, ip);
  }

  @Delete("ayarlar/calisanlar/:id")
  @RequireCap("randevu.ayarlar.yonet")
  async calisanSil(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.calisanSil(id, user, ip);
  }

  // ===========================================================================
  // Ayarlar — yetkili telefonlar (n8n K1 auth listesi; prd-randevu-n8n.md §4.3).
  // Firma (tenant_admin) yönetir; n8n API key'in aksine bu SÜPER ADMIN'de DEĞİL.
  // ===========================================================================

  @Get("ayarlar/yetkili-telefonlar")
  @RequireCap("randevu.ayarlar.yonet")
  async yetkiliTelefonlarGetir(@CurrentUser() user: CurrentUserType) {
    return { data: await this.randevuService.yetkiliTelefonlarGetir(user) };
  }

  @Post("ayarlar/yetkili-telefonlar")
  @RequireCap("randevu.ayarlar.yonet")
  async yetkiliTelefonEkle(
    @Body(new ZodValidationPipe(CreateYetkiliTelefonSchema)) dto: CreateYetkiliTelefonDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.yetkiliTelefonEkle(dto, user, ip);
  }

  @Patch("ayarlar/yetkili-telefonlar/:id")
  @RequireCap("randevu.ayarlar.yonet")
  async yetkiliTelefonGuncelle(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateYetkiliTelefonSchema)) dto: UpdateYetkiliTelefonDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.yetkiliTelefonGuncelle(id, dto, user, ip);
  }

  @Delete("ayarlar/yetkili-telefonlar/:id")
  @RequireCap("randevu.ayarlar.yonet")
  async yetkiliTelefonSil(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.yetkiliTelefonSil(id, user, ip);
  }

  // ===========================================================================
  // Ayarlar — etiketler
  // ===========================================================================

  @Get("ayarlar/etiketler")
  @RequireCap("randevu.ayarlar.yonet")
  async etiketlerGetir(@CurrentUser() user: CurrentUserType) {
    return { data: await this.randevuService.etiketlerGetir(user) };
  }

  @Post("ayarlar/etiketler")
  @RequireCap("randevu.ayarlar.yonet")
  async etiketOlustur(
    @Body(new ZodValidationPipe(CreateEtiketSchema)) dto: CreateEtiketDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.etiketOlustur(dto, user, ip);
  }

  @Patch("ayarlar/etiketler/:id")
  @RequireCap("randevu.ayarlar.yonet")
  async etiketGuncelle(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateEtiketSchema)) dto: UpdateEtiketDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.etiketGuncelle(id, dto, user, ip);
  }

  @Delete("ayarlar/etiketler/:id")
  @RequireCap("randevu.ayarlar.yonet")
  async etiketSil(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.etiketSil(id, user, ip);
  }

  // ===========================================================================
  // Ayarlar — diller
  // ===========================================================================

  @Get("ayarlar/diller")
  @RequireCap("randevu.ayarlar.yonet")
  async dillerGetir(@CurrentUser() user: CurrentUserType) {
    return { data: await this.randevuService.dillerGetir(user) };
  }

  @Post("ayarlar/diller")
  @RequireCap("randevu.ayarlar.yonet")
  async dilOlustur(
    @Body(new ZodValidationPipe(CreateDilSchema)) dto: CreateDilDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.dilOlustur(dto, user, ip);
  }

  @Delete("ayarlar/diller/:id")
  @RequireCap("randevu.ayarlar.yonet")
  async dilSil(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.dilSil(id, user, ip);
  }

  // ===========================================================================
  // Ayarlar — KVKK metni (R2'de kurulan TEMEL mekanik; bkz. randevu.service.ts dosya başı)
  // ===========================================================================

  @Get("ayarlar/kvkk")
  @RequireCap("randevu.ayarlar.yonet")
  async kvkkGetir(
    @Query(new ZodValidationPipe(KvkkQuerySchema)) query: KvkkQuery,
    @CurrentUser() user: CurrentUserType,
  ) {
    return { data: await this.randevuService.kvkkGetir(user, query.dil) };
  }

  @Post("ayarlar/kvkk")
  @RequireCap("randevu.ayarlar.yonet")
  async kvkkYayinla(
    @Body(new ZodValidationPipe(CreateKvkkMetinSchema)) dto: CreateKvkkMetinDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.kvkkYayinla(dto, user, ip);
  }

  // ===========================================================================
  // R2 — randevu oluştur/düzenle/iptal/onayla/reddet/tamamla/gelmedi/liste/detay/talepler
  //
  // NOT: "liste" ve "talepler" (tek segment) `:id` (tek segment) ile çakışabileceğinden
  // Nest route eşleştirme sırası gereği ikisi de aşağıda ":id" uçlarından ÖNCE tanımlıdır.
  // ===========================================================================

  @Post()
  @RequireCap("randevu.randevu.olustur")
  async randevuOlustur(
    @Body(new ZodValidationPipe(CreateRandevuSchema)) dto: CreateRandevuDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.randevuOlustur(dto, user, ip);
  }

  @Get("liste")
  @RequireCap("randevu.takvim.goruntule")
  async randevuListe(
    @Query(new ZodValidationPipe(ListeRandevuQuerySchema)) query: ListeRandevuQuery,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.randevuService.randevuListe(user, query);
  }

  @Get("talepler")
  @RequireCap("randevu.takvim.goruntule")
  async randevuTalepler(
    @Query(new ZodValidationPipe(TalepRandevuQuerySchema)) query: TalepRandevuQuery,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.randevuService.randevuTalepler(user, query);
  }

  // Rapor (R5) — ayrı yetki: randevu.rapor.goruntule. İki-segment yol olduğundan
  // `:id` ile çakışmaz; yine de okunabilirlik için detay uçlarından önce.
  @Get("rapor/ozet")
  @RequireCap("randevu.rapor.goruntule")
  async raporOzet(
    @Query(new ZodValidationPipe(RaporOzetQuerySchema)) query: RaporOzetQuery,
    @CurrentUser() user: CurrentUserType,
  ) {
    return { data: await this.randevuService.raporOzet(user, query) };
  }

  @Get("rapor/detay")
  @RequireCap("randevu.rapor.goruntule")
  async raporDetay(
    @Query(new ZodValidationPipe(RaporDetayQuerySchema)) query: RaporDetayQuery,
    @CurrentUser() user: CurrentUserType,
  ) {
    return { data: await this.randevuService.raporDetay(user, query) };
  }

  @Get(":id")
  @RequireCap("randevu.takvim.goruntule")
  async randevuDetay(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: CurrentUserType) {
    return { data: await this.randevuService.randevuDetay(id, user) };
  }

  @Patch(":id")
  @RequireCap("randevu.randevu.duzenle")
  async randevuGuncelle(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateRandevuSchema)) dto: UpdateRandevuDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.randevuGuncelle(id, dto, user, ip);
  }

  @Post(":id/iptal")
  @RequireCap("randevu.randevu.iptal")
  async randevuIptal(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.randevuIptal(id, user, ip);
  }

  @Post(":id/onayla")
  @RequireCap("randevu.randevu.duzenle")
  async randevuOnayla(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.randevuOnayla(id, user, ip);
  }

  @Post(":id/reddet")
  @RequireCap("randevu.randevu.iptal")
  async randevuReddet(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ReddetRandevuSchema)) dto: ReddetRandevuDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.randevuReddet(id, dto, user, ip);
  }

  @Post(":id/tamamla")
  @RequireCap("randevu.randevu.duzenle")
  async randevuTamamla(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(TamamlaRandevuSchema)) dto: TamamlaRandevuDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.randevuTamamla(id, dto, user, ip);
  }

  @Post(":id/gelmedi")
  @RequireCap("randevu.randevu.duzenle")
  async randevuGelmedi(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(GelmediRandevuSchema)) dto: GelmediRandevuDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.randevuGelmedi(id, dto, user, ip);
  }
}
