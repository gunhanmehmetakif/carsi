-- 0011_musteri_bulma_istek_sayisi — arama başına harcanan SerpAPI isteği görünür olur.
--
-- Neden: kotanın birimi bir arama değil, bir SerpAPI İSTEĞİdir (sayfa çağrısı). Kullanıcı
-- panelde yalnız "kalan kota"yı görüyordu; hangi aramanın ne kadar yediğini göremiyordu,
-- dolayısıyla kotasının nereye gittiğini takip edemiyordu. Sayı zaten audit_log'da
-- (musteri_bulma.arama.istek) vardı ama arama satırından okunamıyordu.
--
-- Geriye dönük kayıtlar 0 kalır (DEFAULT 0) — o aramaların gerçek istek sayısı
-- audit_log'dan türetilebilir ama backfill edilmez: audit retention'ı bu kolondan
-- bağımsızdır ve 0, "ölçülmedi" anlamında dürüst bir başlangıçtır.

ALTER TABLE "musteri_bulma_arama"
  ADD COLUMN IF NOT EXISTS "istek_sayisi" INTEGER NOT NULL DEFAULT 0;
