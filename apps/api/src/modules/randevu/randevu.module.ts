/**
 * RandevuModule — Randevu modülü NestJS modülü (MODULE-STANDARD §1.1).
 *
 * Self-register: randevu.manifest.ts ile ModulesRegistryService'e kayıtlanır
 * (core/modules/registered-modules.ts). Global servisler (PrismaModule,
 * CommonModule, RealtimeModule, CryptoModule) @Global olduğundan import gerekmez.
 *
 * Klasör: modules/randevu/ (MODULE-STANDARD §1.13 id="randevu")
 */
import { Module } from "@nestjs/common";
import { RandevuService } from "./randevu.service";
import { RandevuController } from "./randevu.controller";
import { RandevuAdminController } from "./randevu-admin.controller";
import { RandevuNabizProvider } from "./randevu.nabiz";
import { RandevuApiProvider } from "./randevu-api.provider";
import { RandevuPublicController } from "./public/randevu-public.controller";
import { RandevuPublicRedisService } from "./public/randevu-public-redis.service";
import { TurnstileService } from "./public/turnstile.service";
import { ApiKeyGuard } from "./public/api-key.guard";
import { OriginGuard } from "./public/origin.guard";
import { IpRateLimitGuard } from "./public/ip-rate-limit.guard";
import { RandevuN8nController } from "./n8n/randevu-n8n.controller";
import { N8nKeyGuard } from "./n8n/n8n-key.guard";
import { N8nRateLimitGuard } from "./n8n/n8n-rate-limit.guard";

@Module({
  controllers: [
    RandevuController,
    RandevuAdminController,
    RandevuPublicController,
    RandevuN8nController, // n8n/otomasyon API (prd-randevu-n8n.md)
  ],
  providers: [
    RandevuService,
    RandevuNabizProvider,
    RandevuApiProvider, // §1.19 Modül Dış API'leri — FirmalarModule bunu MODUL_API_PROVIDERS'a bağlar
    // R4 — net-yeni public API altyapısı (ApiKeyGuard/Turnstile/Redis rate-limit).
    RandevuPublicRedisService,
    TurnstileService,
    ApiKeyGuard,
    OriginGuard,
    IpRateLimitGuard,
    // n8n API altyapısı (prd-randevu-n8n.md §2) — anahtar guard + anahtar-başına rate-limit.
    N8nKeyGuard,
    N8nRateLimitGuard,
  ],
  // Tenant-app katmanı RandevuNabizProvider'ı (hub nabzı, §1.18) kullanır.
  // FirmalarModule RandevuApiProvider'ı (§1.19) kullanır.
  exports: [RandevuNabizProvider, RandevuApiProvider],
})
export class RandevuModule {}
