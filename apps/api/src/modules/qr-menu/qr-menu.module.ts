/**
 * QrMenuModule — QR Dijital Menü modülü (MODULE-STANDARD §1.1).
 *
 * Self-register: manifest.ts ile ModulesRegistryService'e kayıtlanır.
 * Cross-module: DuyuruModule import edilir → DuyuruGate misafir menüde duyuru şeridi için.
 * Global servisler (PrismaModule, CommonModule, RealtimeModule, FilesModule)
 * @Global() olduğundan import gerekmez.
 *
 * Klasör: modules/qr-menu/  (MODULE-STANDARD §1.13 id="qr")
 */
import { Module } from "@nestjs/common";

import { QrMenuService, DUYURU_GATE_TOKEN } from "./qr-menu.service";
import { QrMenuController } from "./qr-menu.controller";
import { PublicQrController } from "./public.controller";
import { QrGate } from "./qr-menu.gate";
import { QrOzetProvider } from "./qr-menu.ozet";
import { QrRaporProvider } from "./qr-menu.rapor";
import { QrNabizProvider } from "./qr-menu.nabiz";
import { DuyuruModule } from "../duyuru/duyuru.module";
import { DuyuruGate } from "../duyuru/duyuru.gate";

@Module({
  imports: [DuyuruModule],
  controllers: [
    QrMenuController,
    PublicQrController,
  ],
  providers: [
    QrMenuService,
    QrGate,
    QrOzetProvider,
    QrRaporProvider,
    QrNabizProvider,
    { provide: DUYURU_GATE_TOKEN, useExisting: DuyuruGate },
  ],
  // Diğer modüller QrGate; platform katmanı QrOzetProvider (özet) + QrRaporProvider (KPI);
  // tenant-app katmanı QrNabizProvider (hub nabzı, §1.18) kullanır.
  exports: [QrGate, QrOzetProvider, QrRaporProvider, QrNabizProvider],
})
export class QrMenuModule {}
