/**
 * AyarlarModule — Platform ayarlar modülü (BACKEND.md §5.5).
 *
 * Endpoints:
 *   GET/PUT /ayarlar/baglantilar          (integration_setting: telegram + uyari_eposta)
 *   POST    /ayarlar/baglantilar/test      (test gönderimi)
 *   GET/PUT /ayarlar/e-posta-sablonlari[/:id]  (email_template CRUD)
 *   POST    /ayarlar/e-posta-sablonlari/:id/onizleme
 *
 * Tüm endpoint'ler: platform_admin.
 * AlertsModule + MailModule global olduğundan import gerekmez.
 */
import { Module } from "@nestjs/common";
import { AyarlarController } from "./ayarlar.controller";
import { AyarlarService } from "./ayarlar.service";

@Module({
  controllers: [AyarlarController],
  providers: [AyarlarService],
})
export class AyarlarModule {}
