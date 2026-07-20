import { Module, NestModule, MiddlewareConsumer } from "@nestjs/common";
import { PrismaModule } from "./core/prisma/prisma.module";
import { TenantModule } from "./core/tenant/tenant.module";
import { CryptoModule } from "./core/crypto/crypto.module";
import { AuthModule } from "./core/auth/auth.module";
import { HealthModule } from "./core/health/health.module";
import { CommonModule } from "./common/common.module";
import { AuthContextMiddleware } from "./common/auth-context.middleware";
import { MailModule } from "./core/mail/mail.module";
import { RealtimeModule } from "./core/realtime/realtime.module";
import { TrashModule } from "./core/trash/trash.module";
import { FilesModule } from "./core/files/files.module";
import { AlertsModule } from "./core/alerts/alerts.module";
import { NotificationsModule } from "./core/notifications/notifications.module";
import { ModulesModule } from "./core/modules/modules.module";
import { KotaModule } from "./core/kota/kota.module";
// Platform (super admin) modülleri
import { FirmalarModule } from "./core/platform/firmalar/firmalar.module";
import { AyarlarModule } from "./core/platform/ayarlar/ayarlar.module";
import { AuditLogModule } from "./core/platform/audit-log/audit-log.module";
import { CopKutusuModule } from "./core/platform/cop-kutusu/cop-kutusu.module";
import { ModullerModule } from "./core/platform/moduller/moduller.module";
// Tenant-app modülleri
import { KullanicilarModule } from "./core/tenant-app/kullanicilar/kullanicilar.module";
import { FirmaModule } from "./core/tenant-app/firma/firma.module";
import { TenantModullerModule } from "./core/tenant-app/moduller/moduller.module";
// İş modülleri
import { QrMenuModule } from "./modules/qr-menu/qr-menu.module";
import { DuyuruModule } from "./modules/duyuru/duyuru.module";
import { MusteriBulmaModule } from "./modules/musteri-bulma/musteri-bulma.module";
import { RandevuModule } from "./modules/randevu/randevu.module";

/**
 * AppModule — Kodbox API kök modülü.
 *
 * Modül sırası: CommonModule ilk (global servisler hazır olmalı),
 * ardından çekirdek modüller, son olarak feature modülleri.
 *
 * NestModule.configure: AuthContextMiddleware tüm route'lara uygulanır.
 * Middleware JWT → req.user set eder + runWithTenant() bağlamını açar.
 */
@Module({
  imports: [
    // Çekirdek (sıra önemli: Common ilk)
    CommonModule,
    PrismaModule,
    TenantModule,
    // CryptoModule TenantModule'den SONRA: RlsBypassService'i (DEK'in loglu bypass
    // kapısı) ondan alır. @Global olduğu için DI sırası bağlayıcı değil, okunabilirlik.
    CryptoModule,
    HealthModule,
    AuthModule,
    MailModule,
    RealtimeModule,
    TrashModule,
    FilesModule,
    AlertsModule,
    NotificationsModule,
    ModulesModule,
    KotaModule,
    // Platform (super admin) endpointleri
    FirmalarModule,
    AyarlarModule,
    AuditLogModule,
    CopKutusuModule,
    ModullerModule,
    // Tenant-app endpointleri
    KullanicilarModule,
    FirmaModule,
    TenantModullerModule,
    // İş modülleri
    QrMenuModule,
    DuyuruModule,
    MusteriBulmaModule,
    RandevuModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(AuthContextMiddleware).forRoutes("*");
  }
}
