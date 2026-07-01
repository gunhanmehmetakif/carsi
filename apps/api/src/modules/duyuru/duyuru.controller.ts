/**
 * DuyuruController — /duyurular[/:id] CRUD (BACKEND.md §5.5, MODULE-STANDARD §3.1).
 *
 * API öneki: /duyurular (MODULE-STANDARD §1.13 kanonik; global prefix /api/v1 main.ts'te).
 * Tüm endpoint'ler JwtAuthGuard + RequireCapGuard (Entitlement ∩ Grant sunucuda).
 * Tenant bağlamı: forCurrentTenant() — AuthContextMiddleware tenantId'yi set eder.
 *
 * Endpoint'ler (BACKEND.md §5.5 Modül Duyuru):
 *   GET    /duyurular          → liste (duyuru.duyuru.olustur capability'si yeter; herhangi birini gören görebilir)
 *   POST   /duyurular          → oluştur (duyuru.duyuru.olustur)
 *   GET    /duyurular/:id      → tek kayıt (duyuru.duyuru.duzenle)
 *   PATCH  /duyurular/:id      → güncelle (duyuru.duyuru.duzenle)
 *   DELETE /duyurular/:id      → soft sil (duyuru.duyuru.sil)
 *
 * Not: Listeyi görmek için en az bir capability gerekir. Pratikte tenant_admin
 * ve tenant_user arasında listeleme için ortak bir "okuma" cap tanımlanmamış;
 * manifest'teki üç cap içinden en kısıtlayıcı olmayan olustur seçildi (okuma kısıtı
 * prd.md'de belirtilmemiş → standart mühendislik kararı: listeye olustur yeter).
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
  ParseUUIDPipe,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RequireCapGuard } from "../../common/guards/require-cap.guard";
import { RequireCap } from "../../common/decorators/require-cap.decorator";
import {
  CurrentUser,
  type CurrentUser as CurrentUserType,
} from "../../common/decorators/current-user.decorator";
import { ClientIp } from "../../common/decorators/client-ip.decorator";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { DuyuruService } from "./duyuru.service";
import {
  CreateDuyuruSchema,
  UpdateDuyuruSchema,
  ListeDuyuruQuerySchema,
  type CreateDuyuruDto,
  type UpdateDuyuruDto,
  type ListeDuyuruQuery,
} from "./dto/duyuru.dto";

@Controller("duyurular")
@UseGuards(JwtAuthGuard, RequireCapGuard)
export class DuyuruController {
  constructor(private readonly duyuruService: DuyuruService) {}

  // -------------------------------------------------------------------------
  // GET /duyurular — liste
  // -------------------------------------------------------------------------
  @Get()
  @RequireCap("duyuru.duyuru.olustur")
  async liste(
    @Query(new ZodValidationPipe(ListeDuyuruQuerySchema))
    query: ListeDuyuruQuery,
    @CurrentUser() user: CurrentUserType,
  ) {
    const { kayitlar, meta } = await this.duyuruService.liste(query, user);
    return { data: kayitlar, meta };
  }

  // -------------------------------------------------------------------------
  // POST /duyurular — oluştur
  // -------------------------------------------------------------------------
  @Post()
  @RequireCap("duyuru.duyuru.olustur")
  async olustur(
    @Body(new ZodValidationPipe(CreateDuyuruSchema)) dto: CreateDuyuruDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.duyuruService.olustur(dto, user, ip);
  }

  // -------------------------------------------------------------------------
  // GET /duyurular/:id — tek kayıt
  // -------------------------------------------------------------------------
  @Get(":id")
  @RequireCap("duyuru.duyuru.duzenle")
  async bul(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: CurrentUserType,
  ) {
    return this.duyuruService.bul(id, user);
  }

  // -------------------------------------------------------------------------
  // PATCH /duyurular/:id — güncelle
  // -------------------------------------------------------------------------
  @Patch(":id")
  @RequireCap("duyuru.duyuru.duzenle")
  async guncelle(
    @Param("id", ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateDuyuruSchema)) dto: UpdateDuyuruDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.duyuruService.guncelle(id, dto, user, ip);
  }

  // -------------------------------------------------------------------------
  // DELETE /duyurular/:id — soft sil
  // -------------------------------------------------------------------------
  @Delete(":id")
  @RequireCap("duyuru.duyuru.sil")
  async sil(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.duyuruService.sil(id, user, ip);
  }
}
