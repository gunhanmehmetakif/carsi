import { Global, Module } from "@nestjs/common";

import { TenantModule } from "../tenant/tenant.module";
import { CryptoService } from "./crypto.service";
import { EnvKekProvider, KEK_PROVIDER } from "./kek-provider";

/**
 * CryptoModule (@Global) — firma bazlı PII şifreleme (SECURITY.md §13).
 *
 * CryptoService her modülde import'suz enjekte edilebilir — KotaModule/AlertsModule
 * deseniyle aynı. PrismaModule zaten @Global; TenantModule ise DEĞİL, bu yüzden
 * RlsBypassService (DEK okuma/yazmanın loglu bypass kapısı) için açıkça import edilir.
 *
 * KEK sağlayıcı bir token arkasında: ileride KMS'e geçilecekse yalnız bu satır
 * değişir (`useClass: KmsKekProvider`), CryptoService'e dokunulmaz.
 *
 * ⚠️ Boot'ta KODBOX_KEK_V1 yoksa EnvKekProvider **throw eder ve uygulama açılmaz**.
 * Bu bilinçlidir: sessizce zayıf/sıfır anahtara düşmek, şifreli sanılan veriyi
 * fiilen korumasız bırakır (eski TOTP_ENC_KEY davranışının tekrarlanmaması).
 */
@Global()
@Module({
  imports: [TenantModule],
  providers: [
    CryptoService,
    { provide: KEK_PROVIDER, useClass: EnvKekProvider },
  ],
  exports: [CryptoService],
})
export class CryptoModule {}
