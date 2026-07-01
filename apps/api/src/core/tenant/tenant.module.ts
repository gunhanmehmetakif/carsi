import { Module } from "@nestjs/common";
import { RlsBypassService } from "./rls-bypass.service";

/**
 * TenantModule — tenant izolasyonu çekirdeği (BACKEND.md §2 `tenant`/`rls`).
 * Faz 0: RLS bypass (loglu) primitifi. Tenant guard + middleware Faz 1'de genişler.
 */
@Module({
  providers: [RlsBypassService],
  exports: [RlsBypassService],
})
export class TenantModule {}
