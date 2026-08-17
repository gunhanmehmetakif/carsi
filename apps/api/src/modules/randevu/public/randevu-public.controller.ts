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
import { ApiTags, ApiOperation, ApiHeader, ApiQuery, ApiResponse, ApiBody } from "@nestjs/swagger";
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

/**
 * OpenAPI belge örnekleri (R5 — API Dokümanları sayfası bunları render eder).
 * TÜM başarı yanıtları global `ResponseInterceptor` tarafından `{ data }` zarfına
 * sarılır (BACKEND.md §5.2) — örnekler bu zarfı BİREBİR yansıtır. Hata yanıtları
 * `{ error: { code, message, details? } }` zarfındadır (AllExceptionsFilter).
 */
const ORNEK = {
  musaitGunler: { data: { gunler: ["2026-08-01", "2026-08-04", "2026-08-05"] } },
  musaitSaatler: { data: { tarih: "2026-08-01", saatler: ["09:00", "09:30", "10:00", "14:00"] } },
  sebepler: {
    data: [
      { id: "6f1a2b3c-4d5e-6f70-8a9b-0c1d2e3f4a5b", ad: "Genel muayene", ozelNitelikli: false },
      { id: "7a2b3c4d-5e6f-7081-9b0c-1d2e3f4a5b6c", ad: "Diş tedavisi", ozelNitelikli: true },
    ],
  },
  calisanlar: {
    data: [
      { id: "8b3c4d5e-6f70-8192-a0c1-2d3e4f5a6b7c", ad: "Dr. Ayşe Yılmaz" },
      { id: "9c4d5e6f-7081-92a3-b1d2-3e4f5a6b7c8d", ad: "Dr. Mehmet Demir" },
    ],
  },
  diller: {
    data: [
      { dilKodu: "tr", ad: "Türkçe", varsayilan: true },
      { dilKodu: "en", ad: "English", varsayilan: false },
    ],
  },
  kvkkMetin: {
    data: {
      aydinlatma: {
        id: "a1b2c3d4-e5f6-7081-92a3-b4c5d6e7f809",
        versiyonNo: 3,
        hash: "sha256:9f2c…",
        kaynak: "firma",
        dilKodu: "tr",
        icerik: "<p>Kişisel verileriniz 6698 sayılı KVKK kapsamında …</p>",
      },
      acikRiza: {
        id: "b2c3d4e5-f607-8192-a3b4-c5d6e7f80912",
        versiyonNo: 1,
        hash: "sha256:1a8b…",
        kaynak: "platform",
        dilKodu: "tr",
        icerik: "<p>Özel nitelikli kişisel verilerimin işlenmesine açık rıza …</p>",
      },
    },
  },
  randevuIstek: {
    ad: "Ayşe",
    soyad: "Yılmaz",
    telefon: "+905321234567",
    sebepId: "6f1a2b3c-4d5e-6f70-8a9b-0c1d2e3f4a5b",
    tarih: "2026-08-01",
    saat: "09:30",
    calisanId: "8b3c4d5e-6f70-8192-a0c1-2d3e4f5a6b7c",
    not: "Öğleden önce tercih ederim",
    dil: "tr",
    etiketIdler: [],
    aydinlatmaOnay: true,
    aydinlatmaMetinId: "a1b2c3d4-e5f6-7081-92a3-b4c5d6e7f809",
    acikRizaOnay: true,
    acikRizaMetinId: "b2c3d4e5-f607-8192-a3b4-c5d6e7f80912",
    turnstileToken: "0.AbCdEf…Turnstile-widget-token",
  },
  randevuYanit: {
    data: { id: "c3d4e5f6-0718-92a3-b4c5-d6e7f8091234", durum: "beklemede", teyitKodu: "9f86d081884c7d659a2feaa0c55ad015" },
  },
} as const;

/** POST /public/randevu gövde şeması (Zod DTO'sunun OpenAPI karşılığı). */
const RANDEVU_BODY_SCHEMA = {
  type: "object",
  required: ["ad", "soyad", "telefon", "tarih", "saat", "aydinlatmaOnay", "aydinlatmaMetinId"],
  properties: {
    ad: { type: "string", maxLength: 100, example: "Ayşe", description: "Kişi adı (şifreli saklanır)." },
    soyad: { type: "string", maxLength: 100, example: "Yılmaz", description: "Kişi soyadı (şifreli saklanır)." },
    telefon: { type: "string", example: "+905321234567", description: "TR cep no; +90 ile E.164'e normalize edilir. Geçersizse 422 `TELEFON_FORMAT`." },
    sebepId: { type: "string", format: "uuid", nullable: true, description: "`GET /sebepler`'den bir id. Yoksa `digerSebep` zorunlu." },
    digerSebep: { type: "string", maxLength: 500, nullable: true, description: "`sebepId` yokken serbest metin sebep." },
    tarih: { type: "string", example: "2026-08-01", description: "YYYY-MM-DD. Geçmiş = 422 `SLOT_GECERSIZ`." },
    saat: { type: "string", example: "09:30", description: "HH:mm. `GET /musait-saatler` dilimlerinden biri olmalı." },
    calisanId: { type: "string", format: "uuid", nullable: true, description: "Çoklu çalışan açıksa `GET /calisanlar`'dan id." },
    not: { type: "string", maxLength: 500, nullable: true, description: "Serbest not (şifreli saklanır)." },
    dil: { type: "string", enum: ["tr", "en", "ar"], description: "Yanıt/kayıt dili. Yoksa firma varsayılanı." },
    etiketIdler: { type: "array", items: { type: "string", format: "uuid" }, maxItems: 20, description: "Opsiyonel etiket id listesi." },
    aydinlatmaOnay: { type: "boolean", example: true, description: "KVKK aydınlatma onayı — `true` zorunlu, aksi halde 422 `AYDINLATMA_ONAY_YOK`." },
    aydinlatmaMetinId: { type: "string", format: "uuid", description: "`GET /kvkk-metin`'deki `aydinlatma.id`. Uyuşmazsa 422 `METIN_REFERANS_GECERSIZ`." },
    acikRizaOnay: { type: "boolean", description: "Sebep `ozelNitelikli` ise `true` zorunlu (422 `ACIK_RIZA_YOK`)." },
    acikRizaMetinId: { type: "string", format: "uuid", nullable: true, description: "Özel nitelikli sebepte `GET /kvkk-metin`'deki `acikRiza.id`." },
    turnstileToken: { type: "string", description: "Cloudflare Turnstile widget token — zorunlu. Geçersizse 403 `TURNSTILE_BASARISIZ`." },
  },
};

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
  @ApiOperation({ summary: "Müsait günler", description: "Önümüzdeki 30 günde en az bir boş dilimi olan günler (Istanbul saati). PII dönmez." })
  @ApiResponse({
    status: 200,
    description: "`gunler`: YYYY-MM-DD dizisi (boş olabilir). `{ data }` zarfında.",
    content: { "application/json": { example: ORNEK.musaitGunler } },
  })
  musaitGunler(@Req() req: Request) {
    return this.randevuService.publicMusaitGunler(req.randevuPublic!.tenantId);
  }

  @Get("musait-saatler")
  @ApiOperation({ summary: "Müsait saatler", description: "Verilen tarihteki boş saat dilimleri (geçmiş saatler hariç; PII dönmez)." })
  @ApiQuery({ name: "tarih", required: true, example: "2026-08-01", description: "YYYY-MM-DD. Geçersiz formatta 422 `VALIDATION`." })
  @ApiResponse({
    status: 200,
    description: "`saatler`: HH:mm dizisi (boş olabilir). `{ data }` zarfında.",
    content: { "application/json": { example: ORNEK.musaitSaatler } },
  })
  musaitSaatler(
    @Query(new ZodValidationPipe(PublicMusaitSaatlerQuerySchema)) query: PublicMusaitSaatlerQuery,
    @Req() req: Request,
  ) {
    return this.randevuService.publicMusaitSaatler(req.randevuPublic!.tenantId, query.tarih);
  }

  @Get("sebepler")
  @ApiOperation({ summary: "Randevu sebepleri", description: "Aktif sebepler (+`ozelNitelikli` bayrağı) seçili dilde. `ozelNitelikli=true` sebeplerde POST'ta açık rıza gerekir." })
  @ApiQuery({ name: "dil", required: false, example: "tr", description: "tr | en | ar. Verilmezse firma varsayılan dili." })
  @ApiResponse({
    status: 200,
    description: "`{ id, ad, ozelNitelikli }` dizisi (sıraya göre). `{ data }` zarfında.",
    content: { "application/json": { example: ORNEK.sebepler } },
  })
  sebepler(@Query(new ZodValidationPipe(PublicDilQuerySchema)) query: PublicDilQuery, @Req() req: Request) {
    return this.randevuService.publicSebepler(req.randevuPublic!.tenantId, query.dil);
  }

  @Get("calisanlar")
  @ApiOperation({ summary: "Çalışanlar", description: "Çoklu çalışan açıksa aktif çalışan listesi; kapalıysa boş dizi." })
  @ApiResponse({
    status: 200,
    description: "`{ id, ad }` dizisi (çoklu çalışan kapalıysa `[]`). `{ data }` zarfında.",
    content: { "application/json": { example: ORNEK.calisanlar } },
  })
  calisanlar(@Req() req: Request) {
    return this.randevuService.publicCalisanlar(req.randevuPublic!.tenantId);
  }

  @Get("diller")
  @ApiOperation({ summary: "Diller", description: "Firmanın aktif dilleri (varsayılan önce). `dilKodu` diğer uçlara `?dil=` olarak geçilir." })
  @ApiResponse({
    status: 200,
    description: "`{ dilKodu, ad, varsayilan }` dizisi. `{ data }` zarfında.",
    content: { "application/json": { example: ORNEK.diller } },
  })
  diller(@Req() req: Request) {
    return this.randevuService.publicDiller(req.randevuPublic!.tenantId);
  }

  @Get("kvkk-metin")
  @ApiOperation({
    summary: "KVKK metni",
    description:
      "Aydınlatma + açık rıza metinleri (firma yayında metni yoksa platform varsayılanına düşer). Dönen `id`, POST'ta `aydinlatmaMetinId`/`acikRizaMetinId` olarak GÖNDERİLMELİ.",
  })
  @ApiQuery({ name: "dil", required: false, example: "tr", description: "tr | en | ar. Verilmezse firma varsayılan dili." })
  @ApiResponse({
    status: 200,
    description: "`{ aydinlatma, acikRiza }` — her biri `{ id, versiyonNo, hash, kaynak, dilKodu, icerik }` veya metin yoksa `null`. `{ data }` zarfında.",
    content: { "application/json": { example: ORNEK.kvkkMetin } },
  })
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
  @ApiBody({
    description: "Randevu talebi. `sebepId` yoksa `digerSebep`, `ozelNitelikli` sebepte açık rıza alanları zorunludur.",
    schema: RANDEVU_BODY_SCHEMA,
    examples: { ornek: { summary: "Tam örnek (özel nitelikli sebep + açık rıza)", value: ORNEK.randevuIstek } },
  })
  @ApiResponse({
    status: 201,
    description: "Randevu oluşturuldu — `{ id, durum, teyitKodu }`. `durum`: onayModu=manuel→`beklemede`, otomatik→`aktif`. `{ data }` zarfında.",
    content: { "application/json": { example: ORNEK.randevuYanit } },
  })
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
    // `ip` Turnstile'a GEÇİRİLMEZ (KVKK K12); yalnız randevu kaydının audit'ine gider.
    const turnstileGecerli = await this.turnstile.dogrula(dto.turnstileToken);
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
