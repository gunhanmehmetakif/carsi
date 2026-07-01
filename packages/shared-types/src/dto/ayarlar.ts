/**
 * Platform — Ayarlar DTO sözleşmesi — BACKEND.md §5.5.
 * Endpoints: GET/PUT /ayarlar/baglantilar, GET/PUT /ayarlar/e-posta-sablonlari[/:id].
 */

/** Bağlantılar — operasyonel uyarı kanalları (Telegram = uyarı kanalı, 2FA değil). */
export interface BaglantilarDto {
  telegram: {
    aktif: boolean;
    /** Token secret olarak tutulur; yanıtta maskelenir. */
    botTokenMaskeli: string | null;
    chatId: string | null;
  };
  uyariEpostasi: {
    aktif: boolean;
    adres: string | null;
  };
}

/** PUT /ayarlar/baglantilar. */
export interface UpdateBaglantilarRequestDto {
  telegram?: {
    aktif?: boolean;
    botToken?: string;
    chatId?: string;
  };
  uyariEpostasi?: {
    aktif?: boolean;
    adres?: string;
  };
}

/** E-posta şablonu (DB'de, panelden düzenlenebilir — SCHEMA §3.3). */
export interface EmailTemplateDto {
  id: string;
  /** örn. "sifre_sifirlama", "yeni_cihaz". */
  anahtar: string;
  ad: string;
  subject: string;
  html: string;
  /** Kullanılabilir placeholder'lar, örn. ["{{ad}}", "{{link}}"]. */
  placeholders: string[];
  updatedAt: string;
}

export type EmailTemplateListeDto = Pick<
  EmailTemplateDto,
  "id" | "anahtar" | "ad" | "updatedAt"
>[];

/** PUT /ayarlar/e-posta-sablonlari/:id. */
export interface UpdateEmailTemplateRequestDto {
  subject?: string;
  html?: string;
}
