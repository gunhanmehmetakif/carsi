/**
 * CopKutusuController — Platform çöp kutusu (BACKEND.md §5.5).
 * GET  /cop-kutusu         → 30 gün çöp listesi (TrashItemDto[])
 * POST /cop-kutusu/:id/geri-yukle → geri yükleme
 * Yalnız platform_admin. prisma.admin bypass.
 */
import {
  Controller,
  Get,
  Post,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { JwtAuthGuard } from "../../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../../common/guards/roles.guard";
import { Roles } from "../../../common/decorators/roles.decorator";
import { CurrentUser as CurrentUserDecorator } from "../../../common/decorators/current-user.decorator";
import type { CurrentUser } from "../../../common/decorators/current-user.decorator";
import { CopKutusuService } from "./cop-kutusu.service";

@Controller("cop-kutusu")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("platform_admin")
export class CopKutusuController {
  constructor(private readonly copKutusuService: CopKutusuService) {}

  /**
   * GET /api/v1/cop-kutusu
   * Geri yüklenmemiş tüm çöp kutusu öğeleri (platform_admin).
   * Yanıt: TrashItemDto[] (kalan gün, ad zenginleştirmeli).
   */
  @Get()
  async listele() {
    const items = await this.copKutusuService.list();
    return { data: items };
  }

  /**
   * POST /api/v1/cop-kutusu/:id/geri-yukle
   * Belirtilen trash_item'ı geri yükler.
   * tur='firma': tenant soft-delete geri alınır, durum aktife döner.
   * tur='modul_veri': ilgili tabloda deleted_at temizlenir.
   * AuditService log: core.cop_kutusu.geri_yukle (TrashService içinde yazılır).
   */
  @Post(":id/geri-yukle")
  @HttpCode(HttpStatus.OK)
  async geriYukle(
    @Param("id") id: string,
    @CurrentUserDecorator() user: CurrentUser,
  ) {
    const result = await this.copKutusuService.geriYukle(id, user);
    return { data: result };
  }
}
