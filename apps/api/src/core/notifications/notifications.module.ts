/**
 * NotificationsModule — Bildirim Çekirdek Servisi (BACKEND.md §2, §5.5).
 * Path: core/notifications/notifications.module.ts
 *
 * NotificationService diğer modüllerde (örn. qr-menu) enjekte edilebilmesi için
 * export edilir — AlertsModule/RealtimeModule ile aynı @Global desen.
 *
 * Bağımlılıklar:
 *   - PrismaModule (@Global): PrismaService inject edilir
 *   - RealtimeModule (@Global): RealtimeService inject edilir (emitToUser)
 */
import { Global, Module } from "@nestjs/common";
import { NotificationService } from "./notification.service";
import { PushSubscriptionService } from "./push-subscription.service";
import { PushQueueService } from "./push-queue.service";
import { PushProcessor } from "./push.processor";
import { NotificationPurgeProcessor } from "./notification-purge.processor";
import { NotificationController } from "./notification.controller";
import { PushController } from "./push.controller";
import { RealtimeModule } from "../realtime/realtime.module";

@Global()
@Module({
  imports: [RealtimeModule],
  controllers: [NotificationController, PushController],
  providers: [
    NotificationService,
    PushSubscriptionService,
    PushQueueService,
    PushProcessor,
    NotificationPurgeProcessor,
  ],
  exports: [NotificationService],
})
export class NotificationsModule {}
