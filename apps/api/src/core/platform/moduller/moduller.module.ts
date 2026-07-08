/**
 * ModullerModule — Kayıtlı modüller listesi + detay + özet (BACKEND.md §5.5).
 * GET /moduller → ModulesRegistryService.listModules().
 * GET /moduller/:id, GET /moduller/:id/ozet → detay + platform özeti.
 * Yalnız platform_admin. ModulesModule global olduğundan import gerekmez.
 *
 * İş modüllerini (QrMenuModule, DuyuruModule) import eder — yalnız export
 * ettikleri `*OzetProvider`e erişmek için (cross-module gate deseniyle aynı;
 * bkz. qr-menu.module.ts → DuyuruModule import). Yeni bir modül `ozet()`
 * sağladığında: modülü buraya import et, sağlayıcısını factory'nin `inject`
 * listesine ekle.
 */
import { Module } from "@nestjs/common";
import { ModullerController } from "./moduller.controller";
import { ModulOzetService } from "./modul-ozet.service";
import { ModulAyarService } from "./modul-ayar.service";
import { MODUL_OZET_PROVIDERS } from "./moduller.tokens";
import { QrMenuModule } from "../../../modules/qr-menu/qr-menu.module";
import { QrOzetProvider } from "../../../modules/qr-menu/qr-menu.ozet";
import { DuyuruModule } from "../../../modules/duyuru/duyuru.module";
import { DuyuruOzetProvider } from "../../../modules/duyuru/duyuru.ozet";
import { MusteriBulmaModule } from "../../../modules/musteri-bulma/musteri-bulma.module";
import { MusteriBulmaOzetProvider } from "../../../modules/musteri-bulma/musteri-bulma.ozet";

@Module({
  imports: [QrMenuModule, DuyuruModule, MusteriBulmaModule],
  controllers: [ModullerController],
  providers: [
    ModulOzetService,
    ModulAyarService,
    {
      provide: MODUL_OZET_PROVIDERS,
      useFactory: (qr: QrOzetProvider, duyuru: DuyuruOzetProvider, musteriBulma: MusteriBulmaOzetProvider) => [
        qr,
        duyuru,
        musteriBulma,
      ],
      inject: [QrOzetProvider, DuyuruOzetProvider, MusteriBulmaOzetProvider],
    },
  ],
})
export class ModullerModule {}
