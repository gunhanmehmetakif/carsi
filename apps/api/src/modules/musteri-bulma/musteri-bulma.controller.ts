/**
 * MusteriBulmaController — /musteri-bulma/* (BACKEND.md §5.5, MODULE-STANDARD §3.1).
 *
 * API öneki: /musteri-bulma (§1.13; global prefix /api/v1 main.ts'te).
 * Tüm endpoint'ler JwtAuthGuard + RequireCapGuard (Entitlement ∩ Grant sunucuda).
 *
 * Endpoint'ler:
 *   GET    /musteri-bulma/kota                          → kalan kota (arama.goruntule)
 *   POST   /musteri-bulma/aramalar                       → başlat (arama.olustur)
 *   GET    /musteri-bulma/aramalar                        → geçmiş liste (arama.goruntule)
 *   GET    /musteri-bulma/aramalar/:id                    → detay + sonuçlar (arama.goruntule)
 *   GET    /musteri-bulma/aramalar/:id/disari-aktar       → Excel/CSV indir (arama.disari_aktar)
 *   DELETE /musteri-bulma/aramalar/:id                    → soft sil (arama.sil)
 */
import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Body,
  Query,
  Res,
  UseGuards,
  ParseUUIDPipe,
} from "@nestjs/common";
import type { Response } from "express";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RequireCapGuard } from "../../common/guards/require-cap.guard";
import { RequireCap } from "../../common/decorators/require-cap.decorator";
import {
  CurrentUser,
  type CurrentUser as CurrentUserType,
} from "../../common/decorators/current-user.decorator";
import { ClientIp } from "../../common/decorators/client-ip.decorator";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { MusteriBulmaService } from "./musteri-bulma.service";
import { aramaExcelBuffer, aramaCsvBuffer, guvenliDosyaAdi } from "./musteri-bulma.export";
import {
  CreateAramaSchema,
  ListeAramaQuerySchema,
  ExportAramaQuerySchema,
  type CreateAramaDto,
  type ListeAramaQuery,
  type ExportAramaQuery,
} from "./dto/arama.dto";

@Controller("musteri-bulma")
@UseGuards(JwtAuthGuard, RequireCapGuard)
export class MusteriBulmaController {
  constructor(private readonly musteriBulmaService: MusteriBulmaService) {}

  // -------------------------------------------------------------------------
  // GET /musteri-bulma/kota — bu ayki kalan SerpAPI istek kotası
  // -------------------------------------------------------------------------
  @Get("kota")
  @RequireCap("musteri_bulma.arama.goruntule")
  async kotaDurum(@CurrentUser() user: CurrentUserType) {
    return this.musteriBulmaService.kotaDurum(user.tenantId!);
  }

  // -------------------------------------------------------------------------
  // POST /musteri-bulma/aramalar — arama başlat
  // -------------------------------------------------------------------------
  @Post("aramalar")
  @RequireCap("musteri_bulma.arama.olustur")
  async olustur(
    @Body(new ZodValidationPipe(CreateAramaSchema)) dto: CreateAramaDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.musteriBulmaService.olustur(dto, user, ip);
  }

  // -------------------------------------------------------------------------
  // GET /musteri-bulma/aramalar — geçmiş liste
  // -------------------------------------------------------------------------
  @Get("aramalar")
  @RequireCap("musteri_bulma.arama.goruntule")
  async liste(
    @Query(new ZodValidationPipe(ListeAramaQuerySchema)) query: ListeAramaQuery,
    @CurrentUser() user: CurrentUserType,
  ) {
    const { kayitlar, meta } = await this.musteriBulmaService.liste(query, user);
    return { data: kayitlar, meta };
  }

  // -------------------------------------------------------------------------
  // GET /musteri-bulma/aramalar/:id — detay + sonuçlar
  // -------------------------------------------------------------------------
  @Get("aramalar/:id")
  @RequireCap("musteri_bulma.arama.goruntule")
  async bul(@Param("id", ParseUUIDPipe) id: string, @CurrentUser() user: CurrentUserType) {
    return this.musteriBulmaService.bul(id, user);
  }

  // -------------------------------------------------------------------------
  // GET /musteri-bulma/aramalar/:id/disari-aktar?format=excel|csv
  // @Res() ile binary response (qr-menu.controller.ts qrKodIndir deseni).
  // -------------------------------------------------------------------------
  @Get("aramalar/:id/disari-aktar")
  @RequireCap("musteri_bulma.arama.disari_aktar")
  async disariAktar(
    @Param("id", ParseUUIDPipe) id: string,
    @Query(new ZodValidationPipe(ExportAramaQuerySchema)) query: ExportAramaQuery,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
    @Res() res: Response,
  ): Promise<void> {
    const arama = await this.musteriBulmaService.disariAktar(id, user, ip);
    const dosyaAdiTaban = `${arama.sektor}-${arama.il}-${arama.ilce}`;

    if (query.format === "excel") {
      const buffer = aramaExcelBuffer(arama.sonuclar);
      res.set({
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": guvenliDosyaAdi(dosyaAdiTaban, "xlsx"),
      });
      res.send(buffer);
    } else {
      const buffer = aramaCsvBuffer(arama.sonuclar);
      res.set({
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": guvenliDosyaAdi(dosyaAdiTaban, "csv"),
      });
      res.send(buffer);
    }
  }

  // -------------------------------------------------------------------------
  // DELETE /musteri-bulma/aramalar/:id — soft sil
  // -------------------------------------------------------------------------
  @Delete("aramalar/:id")
  @RequireCap("musteri_bulma.arama.sil")
  async sil(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.musteriBulmaService.sil(id, user, ip);
  }
}
