/**
 * FirmaController — tenant_admin firma profili (BACKEND.md §5.5).
 * Base path: /firma
 *
 * GET /firma/profil  — firma bilgilerini döndür
 * PATCH /firma/profil — ad + logo güncelle; slug değişmez (immutable)
 *
 * PATCH multipart/form-data alanları:
 *   ad   — opsiyonel metin
 *   logo — opsiyonel dosya (image/*); FilesService.uploadPublic ile R2'ye yüklenir
 *
 * Tüm endpoint'ler JwtAuthGuard + RolesGuard(@Roles('tenant_admin')) korumalı.
 */
import {
  Controller,
  Get,
  Patch,
  Body,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";

import { FirmaService } from "./firma.service";
import type { UploadedLogoFile } from "./firma.service";
import { JwtAuthGuard } from "../../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../../common/guards/roles.guard";
import { Roles } from "../../../common/decorators/roles.decorator";
import { CurrentUser } from "../../../common/decorators/current-user.decorator";
import type { CurrentUser as CurrentUserType } from "../../../common/decorators/current-user.decorator";
import { ClientIp } from "../../../common/decorators/client-ip.decorator";

@Controller("firma")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("tenant_admin")
export class FirmaController {
  constructor(private readonly firmaService: FirmaService) {}

  /** GET /firma/profil */
  @Get("profil")
  getProfil(@CurrentUser() user: CurrentUserType) {
    return this.firmaService.getProfil(user);
  }

  /**
   * PATCH /firma/profil — ad + logo güncelle.
   *
   * İstemci multipart/form-data gönderir:
   *   - ad   : string (opsiyonel)
   *   - logo : File  (opsiyonel; image/*)
   *
   * Slug salt-okunurdur — body'de olsa bile değiştirilmez.
   */
  @Patch("profil")
  @UseInterceptors(
    FileInterceptor("logo", {
      // Boyut sınırı: 5 MB (platform adminin logo yüklemesi için makul)
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (
        _req,
        file: { mimetype: string },
        cb: (err: Error | null, accept: boolean) => void,
      ) => {
        if (file.mimetype.startsWith("image/")) {
          cb(null, true);
        } else {
          cb(new Error("Yalnızca resim dosyaları yüklenebilir"), false);
        }
      },
    }),
  )
  guncelleProfil(
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string,
    @Body("ad") ad: string | undefined,
    // @types/multer kurulu olmadığı için any; UploadedLogoFile ile tip dönüşümü
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    @UploadedFile() logo: any,
  ) {
    const logoFile = logo as UploadedLogoFile | undefined;
    return this.firmaService.guncelleProfil(user, { ad }, logoFile, ip);
  }
}
