/**
 * AuthModule — kimlik + oturum + 2FA (BUILD CONTRACT §3, BACKEND.md §2).
 *
 * Sağladıkları:
 *   - AuthService   : login/refresh/logout/forgot/reset/setup + 2FA + me işlemleri
 *   - AuthController: POST /auth/login|refresh|logout|forgot|reset|setup
 *   - MeController  : GET/PATCH /me, GET /me/abilities, POST /me/sifre,
 *                     GET|DELETE /me/oturumlar/:id, POST /me/2fa/enroll|verify|recovery
 *
 * AuthService dışa export edilir: FirmalarModule + TrashModule verifyTotp() kullanır.
 *
 * Bağımlılıklar (global servisler — import gerekmez):
 *   PrismaService, JwtService (CommonModule), AuditService, AbilityService (CommonModule),
 *   MailService (MailModule @Global), RealtimeService (RealtimeModule — @Optional inject).
 */
import { Module } from "@nestjs/common";
import { AuthService } from "./auth.service";
import { AuthController } from "./auth.controller";
import { MeController } from "./me.controller";

@Module({
  controllers: [AuthController, MeController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
