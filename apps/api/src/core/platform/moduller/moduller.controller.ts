/**
 * ModullerController — GET /moduller (BACKEND.md §5.5).
 * Kayıtlı modüllerin manifest listesi (platform_admin).
 * ModulesRegistryService.listModules() → ModuleRegistryDto[].
 */
import { Controller, Get, UseGuards } from "@nestjs/common";
import { JwtAuthGuard } from "../../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../../common/guards/roles.guard";
import { Roles } from "../../../common/decorators/roles.decorator";
import { ModulesRegistryService } from "../../modules/modules-registry.service";

export interface ModuleRegistryDto {
  id: string;
  ad: string;
  aktif: boolean;
  capabilities: string[];
  icOzellikler: string[];
  realtimeEventler: string[];
  misafirYuzeyVar: boolean;
}

@Controller("moduller")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("platform_admin")
export class ModullerController {
  constructor(private readonly modullerService: ModulesRegistryService) {}

  /**
   * GET /api/v1/moduller
   * Kayıtlı modüller (manifest + DB kaydı birleştirme).
   * Hem aktif hem tarihsel (kaldırılmış) modüller listelenir.
   * Yanıt: ModuleRegistryDto[]
   */
  @Get()
  async listele() {
    const items = await this.modullerService.listModules();

    const data: ModuleRegistryDto[] = items.map((item) => ({
      id: item.id,
      ad: item.ad,
      aktif: item.aktif,
      capabilities: item.manifest?.capabilities ?? [],
      icOzellikler: item.manifest?.icOzellikler ?? [],
      realtimeEventler: item.manifest?.realtimeEventler ?? [],
      misafirYuzeyVar: item.manifest?.misafirYuzey != null,
    }));

    return { data };
  }
}
