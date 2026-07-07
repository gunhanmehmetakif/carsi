/**
 * PushController — /push/abone, /push/abonelik-iptal (BACKEND.md §5.5).
 * Girişli — ek capability gerekmez. Burada yalnız abonelik kaydı; gerçek gönderim
 * NotificationService → PushQueueService → PushProcessor (BullMQ 'push', Faz C).
 */
import { Body, Controller, Post, Req, UseGuards, HttpCode, HttpStatus } from "@nestjs/common";
import type { Request } from "express";

import { PushSubscriptionService } from "./push-subscription.service";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { CurrentUser as CurrentUserType } from "../../common/decorators/current-user.decorator";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import {
  PushAboneSchema,
  PushAbonelikIptalSchema,
  type PushAboneRequestDto,
  type PushAbonelikIptalRequestDto,
} from "./dto/notification.dto";

@Controller("push")
@UseGuards(JwtAuthGuard)
export class PushController {
  constructor(private readonly pushSubscriptionService: PushSubscriptionService) {}

  /** POST /push/abone — body: { endpoint, keys: { p256dh, auth } } */
  @Post("abone")
  @HttpCode(HttpStatus.OK)
  abone(
    @CurrentUser() user: CurrentUserType,
    @Req() req: Request,
    @Body(new ZodValidationPipe(PushAboneSchema)) dto: PushAboneRequestDto,
  ) {
    const userAgent = req.headers["user-agent"] ?? null;
    return this.pushSubscriptionService.abone(user, dto, userAgent);
  }

  /** POST /push/abonelik-iptal — body: { endpoint } */
  @Post("abonelik-iptal")
  @HttpCode(HttpStatus.OK)
  abonelikIptal(
    @CurrentUser() user: CurrentUserType,
    @Body(new ZodValidationPipe(PushAbonelikIptalSchema)) dto: PushAbonelikIptalRequestDto,
  ) {
    return this.pushSubscriptionService.abonelikIptal(user, dto);
  }
}
