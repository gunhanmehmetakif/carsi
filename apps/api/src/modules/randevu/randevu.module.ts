/**
 * RandevuModule — Randevu modülü NestJS modülü (MODULE-STANDARD §1.1).
 *
 * Self-register: randevu.manifest.ts ile ModulesRegistryService'e kayıtlanır
 * (core/modules/registered-modules.ts). Global servisler (PrismaModule,
 * CommonModule, RealtimeModule, CryptoModule) @Global olduğundan import gerekmez.
 *
 * Klasör: modules/randevu/ (MODULE-STANDARD §1.13 id="randevu")
 */
import { Module } from "@nestjs/common";
import { RandevuService } from "./randevu.service";
import { RandevuController } from "./randevu.controller";
import { RandevuAdminController } from "./randevu-admin.controller";
import { RandevuNabizProvider } from "./randevu.nabiz";

@Module({
  controllers: [RandevuController, RandevuAdminController],
  providers: [RandevuService, RandevuNabizProvider],
  // Tenant-app katmanı RandevuNabizProvider'ı (hub nabzı, §1.18) kullanır.
  exports: [RandevuNabizProvider],
})
export class RandevuModule {}
