/**
 * TenantModullerModule — firma panelindeki modül ana sayfası (hub) / nabız
 * (MODULE-STANDARD.md §1.18). Platform tarafındaki `ModullerModule`'ün (§1.14)
 * tenant ikizi; onunla aynı self-register desenini kullanır.
 *
 * İş modüllerini (QrMenuModule vb.) yalnız export ettikleri `*NabizProvider`e
 * erişmek için import eder — core hiçbir modülü isimle bilmez, sözleşmeyle bağlanır.
 *
 * Yeni bir modül `nabiz()` sağladığında YALNIZ şu üç satır değişir:
 *   1. modülü `imports`'a ekle
 *   2. sağlayıcısını factory parametresine ekle
 *   3. sağlayıcısını `inject` listesine ekle
 * Başka hiçbir core dosyasına dokunulmaz.
 */
import { Module } from "@nestjs/common";
import { TenantModullerController } from "./moduller.controller";
import { ModulNabizService } from "./modul-nabiz.service";
import { MODUL_NABIZ_PROVIDERS } from "./moduller.tokens";
import { QrMenuModule } from "../../../modules/qr-menu/qr-menu.module";
import { QrNabizProvider } from "../../../modules/qr-menu/qr-menu.nabiz";
import { MusteriBulmaModule } from "../../../modules/musteri-bulma/musteri-bulma.module";
import { MusteriBulmaNabizProvider } from "../../../modules/musteri-bulma/musteri-bulma.nabiz";
import { RandevuModule } from "../../../modules/randevu/randevu.module";
import { RandevuNabizProvider } from "../../../modules/randevu/randevu.nabiz";

@Module({
  imports: [QrMenuModule, MusteriBulmaModule, RandevuModule],
  controllers: [TenantModullerController],
  providers: [
    ModulNabizService,
    {
      provide: MODUL_NABIZ_PROVIDERS,
      useFactory: (
        qr: QrNabizProvider,
        musteriBulma: MusteriBulmaNabizProvider,
        randevu: RandevuNabizProvider,
      ) => [qr, musteriBulma, randevu],
      inject: [QrNabizProvider, MusteriBulmaNabizProvider, RandevuNabizProvider],
    },
  ],
})
export class TenantModullerModule {}
