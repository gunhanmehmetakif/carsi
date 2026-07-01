/**
 * PublicQrController — misafir yüzey endpointleri (BACKEND.md §5.5, prd.md §Anonim/public).
 *
 * Auth YOK. Tenant çözümü: `x-kodbox-tenant-slug` header'ı (veya `?slug=`)
 * verilmişse ÖNCELİKLİ kabul edilir; yoksa Host header'ından çözülür
 * (prisma.admin). Web tarafı sabit bir API domain'ine fetch yaptığından Host
 * her zaman gerçek tenant subdomain'ini yansıtmayabilir — bu yüzden açık
 * slug override desteklenir.
 * Rate limit: @nestjs/throttler (60/dk; global ayarı geçersiz kılar).
 * Garson çağrı: entitlement kontrolü + Redis cooldown (mesa başına 60sn).
 *
 * Bu controller QrMenuModule içinde tanımlıdır; ayrı "PublicModule" DEĞİLDİR.
 * AppModule global prefix "/api/v1" → tam path: /api/v1/public/...
 */
import {
  Controller,
  Get,
  Post,
  Param,
  Headers,
  Query,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";

import { QrMenuService } from "./qr-menu.service";

@Controller("public")
export class PublicQrController {
  constructor(private readonly qrMenuService: QrMenuService) {}

  /**
   * GET /public/menu/:masaKodu
   * Tenant, `x-kodbox-tenant-slug` header'ı / `?slug=` (öncelikli) ya da
   * Host'tan çözülür; yayınlanmış menü + duyurular döner.
   * Rate limit: 60 istek/dakika (IP başına).
   */
  @Get("menu/:masaKodu")
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  getirPublicMenu(
    @Param("masaKodu") masaKodu: string,
    @Headers("host") host: string,
    @Headers("x-kodbox-tenant-slug") slugHeader: string | undefined,
    @Query("slug") slugQuery: string | undefined,
  ) {
    return this.qrMenuService.publicMenuGetir(
      masaKodu,
      host ?? "",
      slugHeader ?? slugQuery,
    );
  }

  /**
   * POST /public/garson-cagri/:masaKodu
   * Entitlement kontrol + cooldown + qr_garson_cagri INSERT + realtime emit.
   * Auth gerektirmez; rate limit global throttler ile korunur. Tenant çözümü
   * yukarıdaki gibi header/`?slug=` öncelikli, yoksa Host.
   */
  @Post("garson-cagri/:masaKodu")
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { limit: 10, ttl: 60000 } }) // Ek güvenlik katmanı (masa başına Redis cooldown da var)
  garsonCagir(
    @Param("masaKodu") masaKodu: string,
    @Headers("host") host: string,
    @Headers("x-kodbox-tenant-slug") slugHeader: string | undefined,
    @Query("slug") slugQuery: string | undefined,
  ) {
    return this.qrMenuService.publicGarsonCagir(
      masaKodu,
      host ?? "",
      slugHeader ?? slugQuery,
    );
  }
}
