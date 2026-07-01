import { Global, Module } from "@nestjs/common";
import { AlertsService } from "./alerts.service";

/**
 * AlertsModule (@Global) — operasyonel uyarı merkezi (BUILD CONTRACT §2, prd.md §Operasyonel Uyarılar).
 *
 * AlertsService her modülde enjekte edilebilir (import gerekmez).
 * PrismaModule ve MailModule @Global olduğundan burada tekrar import EDİLMEZ.
 *
 * Class adı ve dosya yolu BUILD CONTRACT §3 app.module import'uyla BİREBİR:
 *   AlertsModule → core/alerts/alerts.module
 */
@Global()
@Module({
  providers: [AlertsService],
  exports: [AlertsService],
})
export class AlertsModule {}
