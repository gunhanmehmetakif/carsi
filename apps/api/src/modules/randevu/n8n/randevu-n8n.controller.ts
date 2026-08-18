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
import { ApiTags, ApiOperation, ApiHeader, ApiResponse, ApiBody, ApiQuery } from "@nestjs/swagger";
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
  N8nCagiranQuerySchema,
  type YetkiKontrolDto,
  type CreateN8nRandevuDto,
  type N8nIptalDto,
  type N8nAraQuery,
  type N8nRaporQuery,
  type N8nGunBloklaDto,
  type N8nGunBlokKaldirQuery,
  type N8nDilQuery,
  type N8nMusaitSaatlerQuery,
  type N8nCagiranQuery,
} from "../dto/randevu-n8n.dto";
import {
  Q_TALEP_EDEN, Q_DIL, Q_TARIH, Q_TARIH_BLOK, Q_DETAY, Q_BASLANGIC, Q_BITIS,
  Q_TIP, Q_ARA_TELEFON, Q_Q, Q_DURUM, Q_SAYFA, Q_ADET,
  BODY_YETKI, BODY_OLUSTUR, BODY_IPTAL, BODY_GUN_BLOKLA,
  RESP_YETKI, RESP_OLUSTUR, RESP_IPTAL, RESP_ARA, RESP_GUN_BLOKLA, RESP_GUN_BLOK_KALDIR,
  RESP_RAPOR, RESP_MUSAIT_GUNLER, RESP_MUSAIT_SAATLER, RESP_SEBEPLER, RESP_CALISANLAR,
  RESP_DILLER, RESP_KVKK,
} from "./randevu-n8n.swagger";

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
  @ApiBody(BODY_YETKI)
  @ApiResponse(RESP_YETKI)
  @ApiResponse({ status: 422, description: "`TELEFON_FORMAT` (biçim) / `VALIDATION` (telefon boş)." })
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
  @ApiBody(BODY_OLUSTUR)
  @ApiResponse(RESP_OLUSTUR)
  @ApiResponse({ status: 409, description: "`SLOT_DOLU` — o slotta zaten aktif/beklemede randevu var." })
  @ApiResponse({ status: 422, description: "`TELEFON_FORMAT` / `SLOT_GECERSIZ` / `TELEFON_SPAM` / `AYDINLATMA_ONAY_YOK` / `ACIK_RIZA_YOK` / `METIN_REFERANS_GECERSIZ` / `VALIDATION`." })
  randevuOlustur(
    @Body(new ZodValidationPipe(CreateN8nRandevuSchema)) dto: CreateN8nRandevuDto,
    @Req() req: Request,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.n8nRandevuOlustur(req.n8n!.tenantId, dto, ip);
  }

  @Post("iptal")
  @ApiOperation({ summary: "Randevu iptal", description: "K1. Hedef: id VEYA telefon+tarih (>1 aday → 422 BELIRSIZ)." })
  @ApiBody(BODY_IPTAL)
  @ApiResponse(RESP_IPTAL)
  @ApiResponse({ status: 404, description: "`RANDEVU_BULUNAMADI` — hedef randevu yok." })
  @ApiResponse({ status: 422, description: "`BELIRSIZ` (details.adaylar[]) / `DURUM_UYGUNSUZ` / `TELEFON_FORMAT` / `VALIDATION`." })
  randevuIptal(
    @Body(new ZodValidationPipe(N8nIptalSchema)) dto: N8nIptalDto,
    @Req() req: Request,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.n8nRandevuIptal(req.n8n!.tenantId, dto, ip);
  }

  @Get("ara")
  @ApiOperation({ summary: "Randevu ara", description: "K1. tip=tarih|telefon|isim. PII çözülü döner; her erişim KVKK loglanır (§7.2)." })
  @ApiQuery(Q_TALEP_EDEN)
  @ApiQuery(Q_TIP)
  @ApiQuery(Q_BASLANGIC)
  @ApiQuery(Q_BITIS)
  @ApiQuery(Q_ARA_TELEFON)
  @ApiQuery(Q_Q)
  @ApiQuery(Q_DURUM)
  @ApiQuery(Q_SAYFA)
  @ApiQuery(Q_ADET)
  @ApiResponse(RESP_ARA)
  @ApiResponse({ status: 422, description: "`ISIM_ARAMA_PENCERE_ZORUNLU` / `TELEFON_FORMAT` / `VALIDATION` (tip=tarih pencere / tip=telefon telefon eksik)." })
  randevuAra(
    @Query(new ZodValidationPipe(N8nAraQuerySchema)) query: N8nAraQuery,
    @Req() req: Request,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.n8nRandevuAra(req.n8n!.tenantId, query, ip);
  }

  @Post("gun-blokla")
  @ApiOperation({ summary: "Gün blokla", description: "K1. Günü tatil yapar + o günün randevularını döndürür. iptalEt=true ise iptal eder (Karar 3)." })
  @ApiBody(BODY_GUN_BLOKLA)
  @ApiResponse(RESP_GUN_BLOKLA)
  @ApiResponse({ status: 422, description: "`TELEFON_FORMAT` / `VALIDATION`." })
  gunBlokla(
    @Body(new ZodValidationPipe(N8nGunBloklaSchema)) dto: N8nGunBloklaDto,
    @Req() req: Request,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.n8nGunBlokla(req.n8n!.tenantId, dto, ip);
  }

  @Delete("gun-blokla")
  @ApiOperation({ summary: "Gün bloğunu kaldır", description: "K1. Tatil kaydını siler. Yoksa 404 BLOK_YOK. Parametreler QUERY'de (gövde değil)." })
  @ApiQuery(Q_TALEP_EDEN)
  @ApiQuery(Q_TARIH_BLOK)
  @ApiResponse(RESP_GUN_BLOK_KALDIR)
  @ApiResponse({ status: 404, description: "`BLOK_YOK` — o tarihte gün bloğu yok." })
  gunBlokKaldir(
    @Query(new ZodValidationPipe(N8nGunBlokKaldirQuerySchema)) query: N8nGunBlokKaldirQuery,
    @Req() req: Request,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.n8nGunBlokKaldir(req.n8n!.tenantId, query.tarih, query.talepEdenTelefon, ip);
  }

  // --- Rapor (K1 + KVKK log — işletme KPI'sı; Dengeli model Rev 0.5) -----------

  @Get("rapor")
  @ApiOperation({ summary: "Rapor özeti", description: "K1. İki tarih aralıklı KPI özeti (Istanbul TZ). ?detay=true zaman serisi ekler. Yetkili telefon zorunlu + KVKK loglanır." })
  @ApiQuery(Q_TALEP_EDEN)
  @ApiQuery(Q_BASLANGIC)
  @ApiQuery(Q_BITIS)
  @ApiQuery(Q_DETAY)
  @ApiResponse(RESP_RAPOR)
  rapor(
    @Query(new ZodValidationPipe(N8nRaporQuerySchema)) query: N8nRaporQuery,
    @Req() req: Request,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.n8nRapor(req.n8n!.tenantId, query, ip);
  }

  // --- §5.8 yardımcı okumalar (PII yok; çağrı telefonu ZORUNLU + hafif log) ----
  // Dengeli model (Rev 0.5): her katalog okumasında `talepEdenTelefon` zorunlu ve
  // loglanır (kim sordu). Yetkili değilse REDDEDİLMEZ — müşteri akışı da kullanır.

  @Get("musait-gunler")
  @ApiOperation({ summary: "Müsait günler", description: "Önümüzdeki 30 günde en az bir boş dilimi olan günler. PII yok; talepEdenTelefon zorunlu + loglanır." })
  @ApiQuery(Q_TALEP_EDEN)
  @ApiResponse(RESP_MUSAIT_GUNLER)
  musaitGunler(
    @Query(new ZodValidationPipe(N8nCagiranQuerySchema)) query: N8nCagiranQuery,
    @Req() req: Request,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.n8nMusaitGunler(req.n8n!.tenantId, query.talepEdenTelefon, ip);
  }

  @Get("musait-saatler")
  @ApiOperation({ summary: "Müsait saatler", description: "Verilen tarihteki boş saat dilimleri (geçmiş hariç). PII yok; talepEdenTelefon zorunlu + loglanır." })
  @ApiQuery(Q_TALEP_EDEN)
  @ApiQuery(Q_TARIH)
  @ApiQuery(Q_DIL)
  @ApiResponse(RESP_MUSAIT_SAATLER)
  musaitSaatler(
    @Query(new ZodValidationPipe(N8nMusaitSaatlerQuerySchema)) query: N8nMusaitSaatlerQuery,
    @Req() req: Request,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.n8nMusaitSaatler(req.n8n!.tenantId, query.tarih, query.talepEdenTelefon, ip);
  }

  @Get("sebepler")
  @ApiOperation({ summary: "Randevu sebepleri", description: "Aktif sebepler (+ozelNitelikli) seçili dilde. talepEdenTelefon zorunlu + loglanır." })
  @ApiQuery(Q_TALEP_EDEN)
  @ApiQuery(Q_DIL)
  @ApiResponse(RESP_SEBEPLER)
  sebepler(
    @Query(new ZodValidationPipe(N8nDilQuerySchema)) query: N8nDilQuery,
    @Req() req: Request,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.n8nSebepler(req.n8n!.tenantId, query.dil, query.talepEdenTelefon, ip);
  }

  @Get("calisanlar")
  @ApiOperation({ summary: "Çalışanlar", description: "Çoklu çalışan açıksa aktif çalışan listesi; kapalıysa boş. talepEdenTelefon zorunlu + loglanır." })
  @ApiQuery(Q_TALEP_EDEN)
  @ApiResponse(RESP_CALISANLAR)
  calisanlar(
    @Query(new ZodValidationPipe(N8nCagiranQuerySchema)) query: N8nCagiranQuery,
    @Req() req: Request,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.n8nCalisanlar(req.n8n!.tenantId, query.talepEdenTelefon, ip);
  }

  @Get("diller")
  @ApiOperation({ summary: "Diller", description: "Firmanın aktif dilleri (varsayılan önce). talepEdenTelefon zorunlu + loglanır." })
  @ApiQuery(Q_TALEP_EDEN)
  @ApiResponse(RESP_DILLER)
  diller(
    @Query(new ZodValidationPipe(N8nCagiranQuerySchema)) query: N8nCagiranQuery,
    @Req() req: Request,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.n8nDiller(req.n8n!.tenantId, query.talepEdenTelefon, ip);
  }

  @Get("kvkk-metin")
  @ApiOperation({ summary: "KVKK metni", description: "Aydınlatma + açık rıza metinleri (firma yoksa platform fallback). Oluştur akışında metin id'leri buradan. talepEdenTelefon zorunlu + loglanır." })
  @ApiQuery(Q_TALEP_EDEN)
  @ApiQuery(Q_DIL)
  @ApiResponse(RESP_KVKK)
  kvkkMetin(
    @Query(new ZodValidationPipe(N8nDilQuerySchema)) query: N8nDilQuery,
    @Req() req: Request,
    @ClientIp() ip: string | null,
  ) {
    return this.randevuService.n8nKvkkMetin(req.n8n!.tenantId, query.dil, query.talepEdenTelefon, ip);
  }
}
