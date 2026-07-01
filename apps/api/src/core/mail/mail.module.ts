import { Global, Module } from "@nestjs/common";
import { MailService } from "./mail.service";
import { MailProcessor } from "./mail.processor";

/**
 * MailModule (@Global) — merkezî kuyruklu mail servisi (BUILD CONTRACT §2).
 * MailService her modülde inject edilebilir; MailProcessor worker'ı OnModuleInit'te başlar.
 */
@Global()
@Module({
  providers: [MailService, MailProcessor],
  exports: [MailService],
})
export class MailModule {}
