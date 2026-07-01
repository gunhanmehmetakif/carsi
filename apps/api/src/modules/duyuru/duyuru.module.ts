/**
 * DuyuruModule — Duyuru modülü NestJS modülü (MODULE-STANDARD §1.1, §1.6).
 *
 * - DuyuruGate EXPORT edilir: QR modülü (ve diğerleri) import ederek
 *   aktifDuyurulariGetir kapısını kullanabilir (cross-module kapı §1.6).
 * - Çatıya dokunulmaz; CommonModule ve PrismaModule @Global olduğu için
 *   inject ederek kullanılır.
 */
import { Module } from "@nestjs/common";
import { DuyuruController } from "./duyuru.controller";
import { DuyuruService } from "./duyuru.service";
import { DuyuruGate } from "./duyuru.gate";

@Module({
  controllers: [DuyuruController],
  providers: [DuyuruService, DuyuruGate],
  exports: [DuyuruGate],
})
export class DuyuruModule {}
