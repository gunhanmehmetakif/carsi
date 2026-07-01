/**
 * FirmalarModule — platform_admin firma yaşam döngüsü (BUILD CONTRACT §1).
 *
 * Dışa aktarılanlar: FirmalarService (başka platformmodüllerin inject etmesi için yok;
 * her modül kendi alanında bağımsız).
 *
 * AuthModule import edilir çünkü FirmalarService AuthService.verifyTotp() kullanır
 * (yıkıcı işlem 2FA doğrulaması — BACKEND.md §5.7, prd.md §Güvenlik).
 *
 * Global servisler (CommonModule @Global): JwtAuthGuard, RolesGuard, AuditService vb.
 * Import gerekmez.
 *
 * Global servisler (TrashModule @Global): TrashService.
 * Global servisler (ModulesModule @Global): ModulesRegistryService.
 *
 * Rota prefix: app.module setGlobalPrefix('api/v1') → tüm rotalar /api/v1/firmalar/...
 */
import { Module } from "@nestjs/common";
import { AuthModule } from "../../auth/auth.module";
import { FirmalarController } from "./firmalar.controller";
import { FirmalarService } from "./firmalar.service";

@Module({
  imports: [
    AuthModule, // AuthService.verifyTotp() için (yıkıcı işlem 2FA)
  ],
  controllers: [FirmalarController],
  providers: [FirmalarService],
})
export class FirmalarModule {}
