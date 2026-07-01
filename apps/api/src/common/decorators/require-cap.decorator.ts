import { SetMetadata } from "@nestjs/common";

/** Metadata anahtarı — RequireCapGuard bu anahtarla okur. */
export const REQUIRE_CAP_KEY = "require_cap";

/**
 * @RequireCap(cap) — bir endpoint için capability zorunluluğu belirler.
 * RequireCapGuard tarafından işlenir; AbilityService.can() ile kontrol eder.
 *
 * Efektif yetki = Entitlement ∩ Grant (SCHEMA.md §2.5).
 * platform_admin her zaman geçer.
 *
 * @param cap Capability string — `<modül>.<kaynak>.<aksiyon>` biçiminde (örn. "qr.urun.olustur")
 *
 * @example
 * \@Post()
 * \@UseGuards(JwtAuthGuard, RequireCapGuard)
 * \@RequireCap('qr.urun.olustur')
 * create(\@Body() dto: CreateUrunDto) { ... }
 */
export const RequireCap = (cap: string) => SetMetadata(REQUIRE_CAP_KEY, cap);
