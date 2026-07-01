import { Global, Module } from "@nestjs/common";
import { ModulesRegistryService } from "./modules-registry.service";

/**
 * ModulesModule — manifest toplama ve self-registration modülü.
 *
 * @Global: ModulesRegistryService tüm uygulama genelinde inject edilebilir
 * (BUILD CONTRACT §2, app.module.ts import listesi).
 *
 * İhraç edilen servis:
 *   - ModulesRegistryService: getManifests(), listModules(), onModuleInit()
 */
@Global()
@Module({
  providers: [ModulesRegistryService],
  exports: [ModulesRegistryService],
})
export class ModulesModule {}
