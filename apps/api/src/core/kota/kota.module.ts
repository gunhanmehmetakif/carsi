import { Global, Module } from "@nestjs/common";
import { KotaService } from "./kota.service";

/**
 * KotaModule (@Global) — modül platform ayarları & kota enforcement (MODULE-STANDARD §1.17).
 *
 * KotaService her modülde enjekte edilebilir (import gerekmez) — AlertsModule deseniyle aynı.
 * PrismaModule, ModulesModule ve AlertsModule zaten @Global olduğundan burada tekrar
 * import EDİLMEZ; app.module.ts'te bu üçünden SONRA import edilmelidir (DI çözümü sırası
 * Nest'te modül import sırasından bağımsızdır, ancak okunabilirlik için bu sıra korunur).
 */
@Global()
@Module({
  providers: [KotaService],
  exports: [KotaService],
})
export class KotaModule {}
