/**
 * RandevuPublicController — firma web sitesinden randevu API'si (R4, PRD §"Public
 * API Endpoint'leri"). Misafir/tenant-branded UI DEĞİL — entegratöre (firma sitesi)
 * sunulan B2B API yüzeyi (randevu.manifest.ts notu).
 *
 * Guard sırası tüm uçlarda (panel/GET/POST fark etmez — PRD §Auth zinciri #1-2, #4):
 *   ApiKeyGuard (tenant çözer + `req.randevuPublic` set eder) → OriginGuard → IpRateLimitGuard.
 * POST'ta ayrıca (bu sıra ile, v1.9 kritik karar — PRD §1121-1125):
 *   [guard'lar] → Idempotency-Key kontrolü → Turnstile → (servis: spam → slot).
 *
 * API öneki: `/public/randevu` (global prefix `/api/v1` ile birlikte tam yol
 * `/api/v1/public/randevu/*`). CORS `*` — main.ts'te route-özel açılır (R4 wiring).
 */
import { Body, Controller, Get, Headers, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiHeader, ApiQuery, ApiResponse } from "@nestjs/swagger";
import type { Request } from "express";
import { ClientIp } from "../../../common/decorators/client-ip.decorator";
import { ZodValidationPipe } from "../../../common/pipes/zod-validation.pipe";
import { AppError } from "../../../common/errors";
import { RandevuService } from "../randevu.service";
import { ApiKeyGuard } from "./api-key.guard";
import { OriginGuard } from "./origin.guard";
import { IpRateLimitGuard } from "./ip-rate-limit.guard";
import { TurnstileService } from "./turnstile.service";
import { RandevuPublicRedisService } from "./randevu-public-redis.service";
import {
  PublicDilQuerySchema,
  PublicMusaitSaatlerQuerySchema,
  CreatePublicRandevuSchema,
  type PublicDilQuery,
  type PublicMusaitSaatlerQuery,
  type CreatePublicRandevuDto,
} from "../dto/randevu-public.dto";

const IDEMPOTENCY_TTL_SN = 600; // 10 dk (PRD §Idempotency)

@ApiTags("Public — Randevu")
@ApiHeader({
  name: "X-Api-Key",
  required: true,
  description: "Firma public API anahtarı (süper admin üretir; `Authorization: Bearer <key>` de kabul edilir). Yoksa/geçersizse 401 `API_KEY_GECERSIZ`.",
})
@ApiHeader({
  name: "Origin",
  required: false,
  description: "Firma izinli origin listesindeyse geçer; değilse 403 `ORIGIN_IZINSIZ` (yumuşak kontrol).",
})
@ApiResponse({ status: 401, description: "`API_KEY_GECERSIZ` — API anahtarı yok/geçersiz/iptal." })
@ApiResponse({ status: 403, description: "`ORIGIN_IZINSIZ` / `TURNSTILE_BASARISIZ`." })
@ApiResponse({ status: 429, description: "`RATE_LIMIT` — IP başına dakikalık istek limiti aşıldı." })
@Controller("public/randevu")
@UseGuards(ApiKeyGuard, OriginGuard, IpRateLimitGuard)
export class RandevuPublicController {
  constructor(
    private readonly randevuService: RandevuService,
    private readonly turnstile: TurnstileService,
    private readonly redis: RandevuPublicRedisService,
  ) {}

  @Get("musait-gunler")
  @ApiOperation({ summary: "Müsait günler", description: "Önümüzdeki 30 günde en az bir boş dilimi olan günler." })
  musaitGunler(@Req() req: Request) {
    return this.randevuService.publicMusaitGunler(req.randevuPublic!.tenantId);
  }

  @Get("musait-saatler")
  @ApiOperation({ summary: "Müsait saatler", description: "Verilen tarihteki boş saat dilimleri (geçmiş saatler hariç; PII dönmez)." })
  @ApiQuery({ name: "tarih", required: true, example: "2026-08-01", description: "YYYY-MM-DD." })
  musaitSaatler(
    @Query(new ZodValidationPipe(PublicMusaitSaatlerQuerySchema)) query: PublicMusaitSaatlerQuery,
    @Req() req: Request,
  ) {
    return this.randevuService.publicMusaitSaatler(req.randevuPublic!.tenantId, query.tarih);
  }

  @Get("sebepler")
  @ApiOperation({ summary: "Randevu sebepleri", description: "Aktif sebepler (+`ozelNitelikli` bayrağı) seçili dilde." })
  @ApiQuery({ name: "dil", required: false, example: "tr", description: "tr | en | ar. Verilmezse firma varsayılan dili." })
  sebepler(@Query(new ZodValidationPipe(PublicDilQuerySchema)) query: PublicDilQuery, @Req() req: Request) {
    return this.randevuService.publicSebepler(req.randevuPublic!.tenantId, query.dil);
  }

  @Get("calisanlar")
  @ApiOperation({ summary: "Çalışanlar", description: "Çoklu çalışan açıksa aktif çalışan listesi (kapalıysa boş)." })
  calisanlar(@Req() req: Request) {
    return this.randevuService.publicCalisanlar(req.randevuPublic!.tenantId);
  }

  @Get("diller")
  @ApiOperation({ summary: "Diller", description: "Firmanın aktif dilleri + varsayılan." })
  diller(@Req() req: Request) {
    return this.randevuService.publicDiller(req.randevuPublic!.tenantId);
  }

  @Get("kvkk-metin")
  @ApiOperation({ summary: "KVKK metni", description: "Aydınlatma + açık rıza metinleri (firma yoksa platform varsayılanına düşer)." })
  @ApiQuery({ name: "dil", required: false, example: "tr", description: "tr | en | ar." })
  kvkkMetin(@Query(new ZodValidationPipe(PublicDilQuerySchema)) query: PublicDilQuery, @Req() req: Request) {
    return this.randevuService.publicKvkkMetin(req.randevuPublic!.tenantId, query.dil);
  }

  @Post()
  @ApiOperation({
    summary: "Randevu oluştur",
    description:
      "KVKK onayı + Turnstile token zorunlu. Teyit kodu döner (iptal linki dönmez). " +
      "Onay moduna göre `aktif`/`beklemede`. Hata kodları: 422 `TELEFON_FORMAT`/`TELEFON_SPAM`/" +
      "`SLOT_GECERSIZ`/`AYDINLATMA_ONAY_YOK`/`ACIK_RIZA_YOK`/`METIN_REFERANS_GECERSIZ`/`VALIDATION`, 409 `SLOT_DOLU`.",
  })
  @ApiHeader({ name: "Idempotency-Key", required: false, description: "Aynı anahtarla 10 dk içinde tekrar → ilk yanıt döner (double-submit önlemi)." })
  @ApiResponse({ status: 201, description: "Randevu oluşturuldu — `{ id, teyitKodu, durum }`." })
  @ApiResponse({ status: 409, description: "`SLOT_DOLU` — seçilen dilim eşzamanlı doldu." })
  @ApiResponse({ status: 422, description: "Doğrulama/iş kuralı hatası (yukarıdaki kod taksonomisi)." })
  async randevuOlustur(
    @Body(new ZodValidationPipe(CreatePublicRandevuSchema)) dto: CreatePublicRandevuDto,
    @Req() req: Request,
    @ClientIp() ip: string | null,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
  ) {
    const tenantId = req.randevuPublic!.tenantId;
    const idemAnahtar = idempotencyKey ? `${tenantId}:${idempotencyKey}` : null;

    if (idemAnahtar) {
      const onbellek = await this.redis.idempotencySonucGetir(idemAnahtar);
      if (onbellek) return JSON.parse(onbellek);
    }

    // Idempotency eşleşmediyse Turnstile burada doğrulanır (tek kullanımlık token —
    // eşleşen retry'da yeniden doğrulanmaz, PRD §1121-1125 v1.9 kritik karar).
    const turnstileGecerli = await this.turnstile.dogrula(dto.turnstileToken, ip);
    if (!turnstileGecerli) {
      throw new AppError("TURNSTILE_BASARISIZ", "Turnstile doğrulaması başarısız", undefined, 403);
    }

    const sonuc = await this.randevuService.publicRandevuOlustur(tenantId, dto, ip);

    if (idemAnahtar) {
      await this.redis.idempotencySonucKaydet(idemAnahtar, JSON.stringify(sonuc), IDEMPOTENCY_TTL_SN);
    }
    return sonuc;
  }
}
