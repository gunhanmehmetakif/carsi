/**
 * FirmalarModule — platform_admin firma yaşam döngüsü (BUILD CONTRACT §1).
 *
 * Dışa aktarılanlar: FirmalarService (başka platformmodüllerin inject etmesi için yok;
 * her modül kendi alanında bağımsız).
 *
 * AuthModule import edilir çünkü FirmalarService AuthService.verifyTotp() kullanır
 * (yıkıcı işlem 2FA doğrulaması — BACKEND.md §5.7, prd.md §Güvenlik).
 *
 * QrMenuModule import edilir — yalnız export ettiği `QrRaporProvider`e erişmek
 * için (cross-module gate deseniyle aynı; bkz. moduller.module.ts → QrOzetProvider
 * wiring). Yeni bir modül `firmaKpi()` sağladığında: modülü buraya import et,
 * sağlayıcısını MODUL_RAPOR_PROVIDERS factory'sinin inject listesine ekle.
 *
 * Global servisler (CommonModule @Global): JwtAuthGuard, RolesGuard, AuditService vb.
 * Import gerekmez.
 *
 * Global servisler (TrashModule @Global): TrashService.
 * Global servisler (ModulesModule @Global): ModulesRegistryService.
 *
 * Rota prefix: app.module setGlobalPrefix('api/v1') → tüm rotalar /api/v1/firmalar/...
 */
import { Module } from "@nestjs/common";
import { AuthModule } from "../../auth/auth.module";
import { FirmalarController } from "./firmalar.controller";
import { FirmalarService } from "./firmalar.service";
import { FirmaModulRaporService } from "./firma-modul-rapor.service";
import { FirmaModulApiService } from "./firma-modul-api.service";
import { MODUL_RAPOR_PROVIDERS, MODUL_API_PROVIDERS } from "./firmalar.tokens";
import { QrMenuModule } from "../../../modules/qr-menu/qr-menu.module";
import { QrRaporProvider } from "../../../modules/qr-menu/qr-menu.rapor";
import { MusteriBulmaModule } from "../../../modules/musteri-bulma/musteri-bulma.module";
import { MusteriBulmaRaporProvider } from "../../../modules/musteri-bulma/musteri-bulma.rapor";
import { RandevuModule } from "../../../modules/randevu/randevu.module";
import { RandevuApiProvider } from "../../../modules/randevu/randevu-api.provider";

@Module({
  imports: [
    AuthModule, // AuthService.verifyTotp() için (yıkıcı işlem 2FA)
    QrMenuModule, // yalnız QrRaporProvider için
    MusteriBulmaModule, // yalnız MusteriBulmaRaporProvider için
    RandevuModule, // yalnız RandevuApiProvider için (§1.19 Modül Dış API'leri)
  ],
  controllers: [FirmalarController],
  providers: [
    FirmalarService,
    FirmaModulRaporService,
    FirmaModulApiService,
    {
      provide: MODUL_RAPOR_PROVIDERS,
      useFactory: (qr: QrRaporProvider, musteriBulma: MusteriBulmaRaporProvider) => [qr, musteriBulma],
      inject: [QrRaporProvider, MusteriBulmaRaporProvider],
    },
    {
      // §1.19 "Modül Dış API'leri" — yeni bir modül dış API'sini bir
      // ModulApiProvider olarak sağladığında burada inject listesine eklenir.
      provide: MODUL_API_PROVIDERS,
      useFactory: (randevu: RandevuApiProvider) => [randevu],
      inject: [RandevuApiProvider],
    },
  ],
})
export class FirmalarModule {}
