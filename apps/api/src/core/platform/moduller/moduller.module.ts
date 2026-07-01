/**
 * ModullerModule — Kayıtlı modüller listesi (BACKEND.md §5.5).
 * GET /moduller → ModulesRegistryService.listModules().
 * Yalnız platform_admin.
 * ModulesModule global olduğundan import gerekmez.
 */
import { Module } from "@nestjs/common";
import { ModullerController } from "./moduller.controller";

@Module({
  controllers: [ModullerController],
})
export class ModullerModule {}
