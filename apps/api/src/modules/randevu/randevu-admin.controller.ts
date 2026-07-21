/**
 * RandevuAdminController — platform varsayılan KVKK metni (super_admin).
 * PRD §BACKEND "Platform varsayılan KVKK metni" — `tenant_id NULL` satırlar,
 * `prisma.admin` ile (RandevuService.kvkkVarsayilanGetir/Yayinla). Firma kendi
 * metnini yayınlayana kadar servis edilen geçici köprü (PRD Not #5/§6b).
 *
 * API öneki: /admin/randevu (moduller.controller.ts ile aynı guard deseni:
 * JwtAuthGuard + RolesGuard + @Roles("platform_admin")).
 *
 * **Konsolidasyon notu (MODULE-STANDARD §1.19 "Modül Dış API'leri"):** Bu
 * controller R4'te ayrıca 5 bespoke `api-key/*` ucu barındırıyordu. Bu uçlar
 * jenerik `/firmalar/:id/moduller/:mid/api/*` uçlarına (§1.19, `RandevuApiProvider`
 * aracılığıyla) TAŞINDI ve buradan KALDIRILDI — tek kanonik yüzey kalsın diye.
 * İş mantığı (`RandevuService.apiKey*`) değişmedi, yalnız çağıran uç değişti.
 */
import { Body, Controller, Get, Post, Query, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { CurrentUser, type CurrentUser as CurrentUserType } from "../../common/decorators/current-user.decorator";
import { ClientIp } from "../../common/decorators/client-ip.decorator";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe";
import { RandevuService } from "./randevu.service";
import {
  KvkkQuerySchema,
  CreateKvkkMetinSchema,
  type KvkkQuery,
  type CreateKvkkMetinDto,
} from "./dto/randevu-kvkk.dto";

@Controller("admin/randevu")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("platform_admin")
export class RandevuAdminController {
  constructor(private readonly randevuService: RandevuService) {}

  @Get("kvkk-varsayilan")
  async kvkkVarsayilanGetir(@Query(new ZodValidationPipe(KvkkQuerySchema)) query: KvkkQuery) {
    return { data: await this.randevuService.kvkkVarsayilanGetir(query.dil) };
  }

  @Post("kvkk-varsayilan")
  async kvkkVarsayilanYayinla(
    @Body(new ZodValidationPipe(CreateKvkkMetinSchema)) dto: CreateKvkkMetinDto,
    @CurrentUser() user: CurrentUserType,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.kvkkVarsayilanYayinla(dto, user, ip);
  }
}
