import { Global, Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { ThrottlerModule } from "@nestjs/throttler";
import { AbilityService } from "./ability.service";
import { AuditService } from "./audit.service";
import { AuthContextMiddleware } from "./auth-context.middleware";
import { JwtAuthGuard } from "./guards/jwt-auth.guard";
import { RolesGuard } from "./guards/roles.guard";
import { RequireCapGuard } from "./guards/require-cap.guard";

/**
 * CommonModule — global paylaşımlı çekirdek bileşenler (BUILD CONTRACT §3).
 *
 * @Global: imports gerekmez; AbilityService, AuditService, guard'lar ve
 * JwtService her modülde inject edilebilir.
 *
 * İçerik:
 *   - AbilityService      : efektif yetki hesaplama (Entitlement ∩ Grant)
 *   - AuditService        : append-only audit log yazımı
 *   - AuthContextMiddleware: global JWT → req.user + runWithTenant bağlamı
 *   - JwtAuthGuard        : 401 (req.user yoksa)
 *   - RolesGuard          : 403 (rol uyuşmazlığı)
 *   - RequireCapGuard     : 403 (capability yoksa)
 *   - JwtModule           : JwtService (sign/verify); access secret env'den
 *   - ThrottlerModule     : global rate-limit (SECURITY.md §4)
 *
 * Middleware bağlama: AppModule.configure() ile tüm route'lara uygulanır.
 * Filter+interceptor: main.ts'te useGlobalFilters/useGlobalInterceptors.
 */
@Global()
@Module({
  imports: [
    JwtModule.register({
      secret: process.env.JWT_ACCESS_SECRET ?? "dev-access-secret-degistir",
      // expiresIn: StringValue | number — ms paketi tipi; string literal ile uyumlu
      // process.env değeri StringValue tipini karşılamadığından sabit varsayılan kullanılır.
      // Token TTL AuthService.sign() çağrısında override edilebilir.
      signOptions: {
        expiresIn: 60 * 15, // 900 saniye = 15 dakika (varsayılan; ACCESS_TOKEN_TTL env ile override)
      },
    }),
    // SECURITY.md §4: genel API rate-limit
    // Endpoint-bazlı ince ayar için @Throttle() dekoratörü kullanılır
    ThrottlerModule.forRoot([
      {
        name: "default",
        ttl: 60_000, // 1 dakika (ms)
        limit: 100,  // kullanıcı/IP başına 100 istek/dk
      },
    ]),
  ],
  providers: [
    AbilityService,
    AuditService,
    AuthContextMiddleware,
    JwtAuthGuard,
    RolesGuard,
    RequireCapGuard,
  ],
  exports: [
    AbilityService,
    AuditService,
    AuthContextMiddleware,
    JwtAuthGuard,
    RolesGuard,
    RequireCapGuard,
    JwtModule,
    ThrottlerModule,
  ],
})
export class CommonModule {}
