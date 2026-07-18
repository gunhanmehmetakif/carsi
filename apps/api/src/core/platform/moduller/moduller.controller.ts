/**
 * ModullerController — GET /moduller, /moduller/:id, /moduller/:id/ozet
 * (BACKEND.md §5.5). Kayıtlı modüllerin manifest listesi + detayı + platform
 * özeti (platform_admin).
 */
import { Controller, Get, Put, Param, Body, UseGuards } from "@nestjs/common";
import type {
  ModulOzetDto,
  ModuleSidebar,
  ModuleMisafirYuzey,
  ModuleDosyaGorunurluk,
} from "@kodbox/module-contract";
import { JwtAuthGuard } from "../../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../../common/guards/roles.guard";
import { Roles } from "../../../common/decorators/roles.decorator";
import {
  CurrentUser as CurrentUserDecorator,
} from "../../../common/decorators/current-user.decorator";
import type { CurrentUser } from "../../../common/decorators/current-user.decorator";
import { ClientIp } from "../../../common/decorators/client-ip.decorator";
import { ZodValidationPipe } from "../../../common/pipes/zod-validation.pipe";
import { notFound } from "../../../common/errors";
import { ModulesRegistryService } from "../../modules/modules-registry.service";
import type { ModulAyarAlani, ModulKotaTanimi } from "../../modules/registered-modules";
import { ModulOzetService } from "./modul-ozet.service";
import { ModulAyarService } from "./modul-ayar.service";
import {
  ModulPlatformAyarGuncelleSchema,
  type ModulPlatformAyarGuncelleDto,
} from "./dto/moduller.zod";

/**
 * Yerel DTO tanımları — @kodbox/shared-types apps/api'nin bağımlılığı değildir
 * (yalnız apps/web tüketir); şekil orada bire bir aynadır (registered-modules.ts
 * ile aynı gerekçe — circular/gereksiz paket bağımlılığı önleme).
 */
export interface ModuleRegistryDto {
  id: string;
  ad: string;
  aktif: boolean;
  capabilities: string[];
  icOzellikler: string[];
  realtimeEventler: string[];
  misafirYuzeyVar: boolean;
}

export interface ModuleDetayDto {
  id: string;
  ad: string;
  ikon: string;
  aciklama?: string;
  surum?: string;
  kategori?: string;
  aktif: boolean;
  capabilities: string[];
  icOzellikler: string[];
  sidebar: ModuleSidebar;
  tablolar: string[];
  realtimeEventler: string[];
  hassasAlanlar: string[];
  dosyaGorunurluk: ModuleDosyaGorunurluk;
  misafirYuzey: ModuleMisafirYuzey | null;
  kapi: string[];
  createdAt: string;
  updatedAt: string;
}

/** GET /moduller/:id/ayarlar → platform ayar şeması + kota şeması + mevcut değerler (§1.17). */
export interface ModulPlatformAyarlariDto {
  platformAyarSemasi: ModulAyarAlani[];
  kotaSemasi: ModulKotaTanimi[];
  degerler: Record<string, unknown>;
}

/** GET /moduller/:id/kota-durum → sistem geneli (tüm firmalar) kota görünümü. */
export interface ModulKotaDurumDto {
  key: string;
  ad: string;
  pencere: "aylik" | "yillik" | "toplam";
  platformLimit: number | null;
  kullanim: number;
}

@Controller("moduller")
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("platform_admin")
export class ModullerController {
  constructor(
    private readonly modullerService: ModulesRegistryService,
    private readonly ozetService: ModulOzetService,
    private readonly ayarService: ModulAyarService,
  ) {}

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

  /**
   * GET /api/v1/moduller/:id
   * Tek modülün tam detayı (manifest + DB kaydı). Yoksa 404.
   */
  @Get(":id")
  async detay(@Param("id") id: string) {
    const item = await this.modullerService.getModulById(id);
    if (!item) throw notFound(`Modül bulunamadı: ${id}`);

    const m = item.manifest;
    const data: ModuleDetayDto = {
      id: item.id,
      ad: item.ad,
      ikon: m?.ikon ?? "puzzle",
      aciklama: m?.aciklama,
      surum: m?.surum,
      kategori: m?.kategori,
      aktif: item.aktif,
      capabilities: m?.capabilities ?? [],
      icOzellikler: m?.icOzellikler ?? [],
      sidebar: m?.sidebar ?? { tip: "link", sayfalar: [] },
      tablolar: m?.tablolar ?? [],
      realtimeEventler: m?.realtimeEventler ?? [],
      // Manifest'te yapılandırılmış (HassasAlan[]) durur; DTO görüntüleme amaçlı
      // düz metin listesi taşır ("tablo.kolon"). Böylece shared-types'ın
      // module-contract'a bağımlı olması (ve tipin yine iki yerde yaşaması) gerekmez.
      hassasAlanlar: (m?.hassasAlanlar ?? []).map(
        (h) => `${h.tablo}.${h.kolonSifreli}`,
      ),
      dosyaGorunurluk: m?.dosyaGorunurluk ?? "yok",
      misafirYuzey: m?.misafirYuzey ?? null,
      kapi: m?.kapi ?? [],
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    };

    return { data };
  }

  /**
   * GET /api/v1/moduller/:id/ozet
   * Modülün platform (sistem geneli) özeti — istatistikler + son hareketler.
   * Sağlayıcı yoksa boş özet döner (bkz. ModulOzetService).
   */
  @Get(":id/ozet")
  async ozet(@Param("id") id: string, @CurrentUserDecorator() user: CurrentUser) {
    const data: ModulOzetDto = await this.ozetService.getOzet(id, user.userId);
    return { data };
  }

  /**
   * GET /api/v1/moduller/:id/ayarlar (MODULE-STANDARD §1.17)
   * Platform ayar şeması + kota şeması + o modülün güncel platform değerleri.
   */
  @Get(":id/ayarlar")
  async getAyarlar(@Param("id") id: string) {
    const data: ModulPlatformAyarlariDto = await this.ayarService.getAyarlar(id);
    return { data };
  }

  /**
   * PUT /api/v1/moduller/:id/ayarlar
   * Semantik doğrulama manifest'ten (bilinmeyen key reddi, tip/min/max).
   */
  @Put(":id/ayarlar")
  async setAyarlar(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(ModulPlatformAyarGuncelleSchema))
    dto: ModulPlatformAyarGuncelleDto,
    @CurrentUserDecorator() user: CurrentUser,
    @ClientIp() ip: string,
  ) {
    const data = await this.ayarService.setAyarlar(id, dto, user.userId, ip);
    return { data };
  }

  /**
   * GET /api/v1/moduller/:id/kota-durum
   * Modülün tüm kotalarının sistem geneli (tüm firmalar toplamı) görünümü.
   */
  @Get(":id/kota-durum")
  async kotaDurum(@Param("id") id: string) {
    const data: ModulKotaDurumDto[] = await this.ayarService.kotaDurum(id);
    return { data };
  }
}
