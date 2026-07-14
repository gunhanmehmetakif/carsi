/**
 * MusteriBulmaModule — Müşteri Bulma modülü NestJS modülü (MODULE-STANDARD §1.1, §1.6).
 *
 * MusteriBulmaWorker providers'a eklenir (export edilmez) — yalnız Nest'in onu
 * instantiate edip onModuleInit'ini (BullMQ Worker) çalıştırması için.
 * Ozet/Rapor/Gate sağlayıcıları EXPORT edilir: core/platform katmanı (moduller.module.ts,
 * firmalar.module.ts) bunları import edip ilgili token factory'lerine ekler (§1.14, §1.16).
 */
import { Module } from "@nestjs/common";
import { MusteriBulmaController } from "./musteri-bulma.controller";
import { MusteriBulmaService } from "./musteri-bulma.service";
import { MusteriBulmaWorker } from "./musteri-bulma.worker";
import { MusteriBulmaOzetProvider } from "./musteri-bulma.ozet";
import { MusteriBulmaRaporProvider } from "./musteri-bulma.rapor";
import { MusteriBulmaNabizProvider } from "./musteri-bulma.nabiz";
import { MusteriBulmaGate } from "./musteri-bulma.gate";

@Module({
  controllers: [MusteriBulmaController],
  providers: [
    MusteriBulmaService,
    MusteriBulmaWorker,
    MusteriBulmaOzetProvider,
    MusteriBulmaRaporProvider,
    MusteriBulmaNabizProvider,
    MusteriBulmaGate,
  ],
  exports: [
    MusteriBulmaOzetProvider,
    MusteriBulmaRaporProvider,
    MusteriBulmaNabizProvider,
    MusteriBulmaGate,
  ],
})
export class MusteriBulmaModule {}
