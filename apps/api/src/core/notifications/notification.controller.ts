/**
 * NotificationController — /bildirimler (BACKEND.md §5.5).
 * Girişli — ek capability gerekmez (yalnız kimlik doğrulama + RLS + user_id filtresi).
 */
import {
  Controller,
  Get,
  Patch,
  Post,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";

import { NotificationService } from "./notification.service";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { CurrentUser as CurrentUserType } from "../../common/decorators/current-user.decorator";

@Controller("bildirimler")
@UseGuards(JwtAuthGuard)
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  /** GET /bildirimler — kendi bildirimlerim (sayfalama, BACKEND.md §5.3). */
  @Get()
  listele(
    @CurrentUser() user: CurrentUserType,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    return this.notificationService.list(
      user.userId,
      user.tenantId,
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 20,
    );
  }

  /** GET /bildirimler/okunmamis-sayisi — Bell rozeti için okunmamış sayaç. */
  @Get("okunmamis-sayisi")
  async okunmamisSayisi(@CurrentUser() user: CurrentUserType) {
    const sayi = await this.notificationService.unreadCount(user.userId, user.tenantId);
    return { sayi };
  }

  /** POST /bildirimler/tumunu-okundu — tüm bildirimlerini okundu işaretle. */
  @Post("tumunu-okundu")
  @HttpCode(HttpStatus.OK)
  async tumunuOkundu(@CurrentUser() user: CurrentUserType) {
    await this.notificationService.markAllRead(user.userId, user.tenantId);
    return { basarili: true };
  }

  /** PATCH /bildirimler/:id/okundu — tek bildirimi okundu işaretle (yalnız kendi receipt'i). */
  @Patch(":id/okundu")
  @HttpCode(HttpStatus.OK)
  async okundu(@CurrentUser() user: CurrentUserType, @Param("id") id: string) {
    await this.notificationService.markRead(user.userId, user.tenantId, id);
    return { basarili: true };
  }
}
