/**
 * TenantModullerController — firma panelindeki modül ana sayfasını (hub) besler
 * (MODULE-STANDARD.md §1.18). Base path: /firma/moduller
 *
 * GET /firma/moduller/:modulId/nabiz — o modülün, bu firmadaki nabzı.
 *
 * Guard notu: yalnız `JwtAuthGuard`. `@Roles("tenant_admin")` KULLANILMAZ —
 * `tenant_user` da sidebar'ında gördüğü modülün hub'ına girebilmelidir. Yetki
 * kapısı rol değil, capability'dir: `ModulNabizService` → `AbilityService.hasModul`
 * (Entitlement ∩ Grant) → yetkisizse 403.
 *
 * Base path `/firma` (FirmaController) ile çakışmaz: Nest için ayrı prefix'tir.
 * Platform tarafındaki `/moduller` (ModullerController, @Roles("platform_admin"))
 * ile de karışmasın diye bilinçli olarak `firma/` altına alındı.
 */
import { Controller, Get, Param, UseGuards } from "@nestjs/common";

import { ModulNabizService } from "./modul-nabiz.service";
import { JwtAuthGuard } from "../../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../../common/decorators/current-user.decorator";
import type { CurrentUser as CurrentUserType } from "../../../common/decorators/current-user.decorator";

@Controller("firma/moduller")
@UseGuards(JwtAuthGuard)
export class TenantModullerController {
  constructor(private readonly nabizService: ModulNabizService) {}

  /** GET /firma/moduller/:modulId/nabiz */
  @Get(":modulId/nabiz")
  nabiz(@Param("modulId") modulId: string, @CurrentUser() user: CurrentUserType) {
    return this.nabizService.getNabiz(modulId, user);
  }
}
