-- 0013_totp_reset — TOTP secret'larını sıfırla (SECURITY.md §13, Faz 3).
--
-- TOTP şifreleme auth.service'teki gömülü (TOTP_ENC_KEY, format "iv:tag:ct") mekanizmadan
-- CryptoService'e (KEK, platform kapsamı, format "v1:iv:tag:ct" + AAD) taşındı. Eski
-- ciphertext'ler yeni servisle çözülemez (farklı format, farklı anahtar; dev'de zaten
-- sıfır-anahtarla yazılmışlardı).
--
-- Kurucu kararı: "sunucuda önemli veri yok, temizleyip baştan başla" → veri migrasyonu
-- (eski anahtarla çöz + yeni anahtarla yeniden şifrele) YAPILMAZ; secret'lar sıfırlanır.
-- 2FA'sı olan kullanıcılar yeniden kurar (/me/2fa/enroll). Böylece geri-alınamaz bir
-- yeniden-şifreleme migration'ının 2FA-lockout riski hiç doğmaz.

UPDATE "user"
SET "totp_secret" = NULL,
    "iki_fa_aktif" = false,
    "updated_at"   = CURRENT_TIMESTAMP
WHERE "totp_secret" IS NOT NULL
   OR "iki_fa_aktif" = true;
