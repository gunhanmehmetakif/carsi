/**
 * RandevuN8nController — n8n/otomasyon (WhatsApp) API yüzeyi (prd-randevu-n8n.md §5).
 * Güvenilir sunucu-sunucu; PII DÖNDÜREBİLİR. Guard zinciri (tüm uçlar):
 *   N8nKeyGuard (tenant çözer + req.n8n) → N8nRateLimitGuard.
 * Turnstile/Origin YOK (n8n tarayıcı değil). K1 (yetkili-telefon) + §7.2 KVKK
 * erişim logu SERVİS katmanında uygulanır (yetkiliTelefonDogrula + n8nErisimLogu).
 *
 * API öneki: `/n8n/randevu` (global prefix `/api/v1` → `/api/v1/n8n/randevu/*`).
 *
 * DAĞITIM SÖZLEŞMESİ (DEPLOY.md §5.1): Bu yüzey HALKA AÇIK DEĞİLDİR. Traefik public
 * router'ında `/api/v1/n8n` bloklanır; n8n API'ye YALNIZ iç Docker ağından ulaşır.
 * Buradaki guard zinciri (nk_ anahtarı + K1 + KVKK log) savunma DERİNLİĞİDİR, tek
 * kontrol değil — birincil kontrol ağ izolasyonudur. App katmanında IP ile "local"
 * ayrımı yapMA: X-Forwarded-For istemci-kontrollü + `trust proxy` yok → spoof edilir.
 */
import { Body, Controller, Delete, Get, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiHeader, ApiResponse } from "@nestjs/swagger";
import type { Request } from "express";
import { ClientIp } from "../../../common/decorators/client-ip.decorator";
import { ZodValidationPipe } from "../../../common/pipes/zod-validation.pipe";
import { RandevuService } from "../randevu.service";
import { N8nKeyGuard } from "./n8n-key.guard";
import { N8nRateLimitGuard } from "./n8n-rate-limit.guard";
import {
  YetkiKontrolSchema,
  CreateN8nRandevuSchema,
  N8nIptalSchema,
  N8nAraQuerySchema,
  N8nRaporQuerySchema,
  N8nGunBloklaSchema,
  N8nGunBlokKaldirQuerySchema,
  N8nDilQuerySchema,
  N8nMusaitSaatlerQuerySchema,
  type YetkiKontrolDto,
  type CreateN8nRandevuDto,
  type N8nIptalDto,
  type N8nAraQuery,
  type N8nRaporQuery,
  type N8nGunBloklaDto,
  type N8nGunBlokKaldirQuery,
  type N8nDilQuery,
  type N8nMusaitSaatlerQuery,
} from "../dto/randevu-n8n.dto";

@ApiTags("n8n — Randevu")
@ApiHeader({
  name: "X-Api-Key",
  required: true,
  description: "Firma n8n API anahtarı (`nk_…`; süper admin üretir; `Authorization: Bearer <key>` de kabul). Yoksa/geçersizse 401 `N8N_KEY_GECERSIZ`.",
})
@ApiResponse({ status: 401, description: "`N8N_KEY_GECERSIZ` — anahtar yok/geçersiz/iptal ya da n8n API kapalı." })
@ApiResponse({ status: 403, description: "`IP_IZINSIZ` / `YETKISIZ_TELEFON` — IP izinsiz ya da talepEdenTelefon yetkili değil (K1)." })
@ApiResponse({ status: 429, description: "`RATE_LIMIT` — anahtar-başına dakikalık istek limiti aşıldı." })
@Controller("n8n/randevu")
@UseGuards(N8nKeyGuard, N8nRateLimitGuard)
export class RandevuN8nController {
  constructor(private readonly randevuService: RandevuService) {}

  // --- Birincil: yetki kontrol (K1 muaf) --------------------------------------

  @Post("yetki-kontrol")
  @ApiOperation({ summary: "Yetki kontrol", description: "Gönderen numara yetkili personel mi? n8n her gelen mesajda çağırır; PII dönmez." })
  yetkiKontrol(
    @Body(new ZodValidationPipe(YetkiKontrolSchema)) dto: YetkiKontrolDto,
    @Req() req: Request,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.n8nYetkiKontrol(req.n8n!.tenantId, dto.telefon, ip);
  }

  // --- Mutasyonlar + PII okuma (K1 + KVKK log) --------------------------------

  @Post()
  @ApiOperation({ summary: "Randevu oluştur", description: "K1 + KVKK. kaynak='n8n'. Onay moduna göre aktif/beklemede. Teyit kodu döner." })
  randevuOlustur(
    @Body(new ZodValidationPipe(CreateN8nRandevuSchema)) dto: CreateN8nRandevuDto,
    @Req() req: Request,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.n8nRandevuOlustur(req.n8n!.tenantId, dto, ip);
  }

  @Post("iptal")
  @ApiOperation({ summary: "Randevu iptal", description: "K1. Hedef: id VEYA telefon+tarih (>1 aday → 422 BELIRSIZ)." })
  randevuIptal(
    @Body(new ZodValidationPipe(N8nIptalSchema)) dto: N8nIptalDto,
    @Req() req: Request,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.n8nRandevuIptal(req.n8n!.tenantId, dto, ip);
  }

  @Get("ara")
  @ApiOperation({ summary: "Randevu ara", description: "K1. tip=tarih|telefon|isim. PII çözülü döner; her erişim KVKK loglanır (§7.2)." })
  randevuAra(
    @Query(new ZodValidationPipe(N8nAraQuerySchema)) query: N8nAraQuery,
    @Req() req: Request,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.n8nRandevuAra(req.n8n!.tenantId, query, ip);
  }

  @Post("gun-blokla")
  @ApiOperation({ summary: "Gün blokla", description: "K1. Günü tatil yapar + o günün randevularını döndürür. iptalEt=true ise iptal eder (Karar 3)." })
  gunBlokla(
    @Body(new ZodValidationPipe(N8nGunBloklaSchema)) dto: N8nGunBloklaDto,
    @Req() req: Request,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.n8nGunBlokla(req.n8n!.tenantId, dto, ip);
  }

  @Delete("gun-blokla")
  @ApiOperation({ summary: "Gün bloğunu kaldır", description: "K1. Tatil kaydını siler. Yoksa 404 BLOK_YOK." })
  gunBlokKaldir(
    @Query(new ZodValidationPipe(N8nGunBlokKaldirQuerySchema)) query: N8nGunBlokKaldirQuery,
    @Req() req: Request,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.n8nGunBlokKaldir(req.n8n!.tenantId, query.tarih, query.talepEdenTelefon, ip);
  }

  // --- Rapor (K1 muaf — PII yok) ----------------------------------------------

  @Get("rapor")
  @ApiOperation({ summary: "Rapor özeti", description: "İki tarih aralıklı KPI özeti (Istanbul TZ). ?detay=true zaman serisi ekler. PII yok." })
  rapor(@Query(new ZodValidationPipe(N8nRaporQuerySchema)) query: N8nRaporQuery, @Req() req: Request) {
    return this.randevuService.n8nRapor(req.n8n!.tenantId, query);
  }

  // --- §5.8 yardımcı okumalar (K1 muaf — PII yok; public servisi reuse) -------

  @Get("musait-gunler")
  @ApiOperation({ summary: "Müsait günler", description: "Önümüzdeki 30 günde en az bir boş dilimi olan günler. PII yok." })
  musaitGunler(@Req() req: Request) {
    return this.randevuService.publicMusaitGunler(req.n8n!.tenantId);
  }

  @Get("musait-saatler")
  @ApiOperation({ summary: "Müsait saatler", description: "Verilen tarihteki boş saat dilimleri (geçmiş hariç). PII yok." })
  musaitSaatler(
    @Query(new ZodValidationPipe(N8nMusaitSaatlerQuerySchema)) query: N8nMusaitSaatlerQuery,
    @Req() req: Request,
  ) {
    return this.randevuService.publicMusaitSaatler(req.n8n!.tenantId, query.tarih);
  }

  @Get("sebepler")
  @ApiOperation({ summary: "Randevu sebepleri", description: "Aktif sebepler (+ozelNitelikli) seçili dilde." })
  sebepler(@Query(new ZodValidationPipe(N8nDilQuerySchema)) query: N8nDilQuery, @Req() req: Request) {
    return this.randevuService.publicSebepler(req.n8n!.tenantId, query.dil);
  }

  @Get("calisanlar")
  @ApiOperation({ summary: "Çalışanlar", description: "Çoklu çalışan açıksa aktif çalışan listesi; kapalıysa boş." })
  calisanlar(@Req() req: Request) {
    return this.randevuService.publicCalisanlar(req.n8n!.tenantId);
  }

  @Get("diller")
  @ApiOperation({ summary: "Diller", description: "Firmanın aktif dilleri (varsayılan önce)." })
  diller(@Req() req: Request) {
    return this.randevuService.publicDiller(req.n8n!.tenantId);
  }

  @Get("kvkk-metin")
  @ApiOperation({ summary: "KVKK metni", description: "Aydınlatma + açık rıza metinleri (firma yoksa platform fallback). Oluştur akışında metin id'leri buradan." })
  kvkkMetin(@Query(new ZodValidationPipe(N8nDilQuerySchema)) query: N8nDilQuery, @Req() req: Request) {
    return this.randevuService.publicKvkkMetin(req.n8n!.tenantId, query.dil);
  }
}
