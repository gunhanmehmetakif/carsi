/**
 * KullanicilarModule — tenant_admin çalışan yönetimi (BUILD CONTRACT §1).
 * Path: core/tenant-app/kullanicilar/kullanicilar.module.ts
 *
 * Endpoint'ler: GET/POST /kullanicilar, GET/PATCH/DELETE /kullanicilar/:id,
 *               GET/PUT /kullanicilar/:id/grants
 *
 * Bağımlılıklar:
 *   - CommonModule (@Global): AbilityService, AuditService, guard'lar inject edilir
 *   - PrismaModule (@Global): PrismaService inject edilir
 */
import { Module } from "@nestjs/common";
import { KullanicilarService } from "./kullanicilar.service";
import { KullanicilarController } from "./kullanicilar.controller";

@Module({
  controllers: [KullanicilarController],
  providers: [KullanicilarService],
})
export class KullanicilarModule {}
