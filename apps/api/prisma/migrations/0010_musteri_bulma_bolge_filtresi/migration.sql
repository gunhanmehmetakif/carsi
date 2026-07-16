-- 0010_musteri_bulma_bolge_filtresi — arama artık hedef bölgeyi adresten doğruluyor.
--
-- Neden: SerpAPI `ll` zoom'u sert bir yarıçap sınırı DEĞİL, Google'a verilen bir odak
-- ipucuydu — kullanıcı 5 km seçse bile başka ilden sonuç dönüyordu. Coğrafi kısıt
-- artık dönen adres üzerinden uygulanıyor (musteri-bulma.konum.ts), dolayısıyla
-- kullanıcıdan yarıçap SORULMUYOR ve `yaricap` kolonunun karşılığı kalmadı.

-- ---------------------------------------------------------------------------
-- 1) ilce nullable — il geneli arama (kullanıcı ilçe seçmezse ilin tümü taranır)
-- ---------------------------------------------------------------------------

ALTER TABLE "musteri_bulma_arama" ALTER COLUMN "ilce" DROP NOT NULL;

-- ---------------------------------------------------------------------------
-- 2) elenen_sayisi — bölge dışı olduğu için hiç kaydedilmeyen tekil sonuç sayısı
--    (panelde "X kayıt bölge dışı olduğu için elendi" olarak gösterilir)
-- ---------------------------------------------------------------------------

ALTER TABLE "musteri_bulma_arama"
  ADD COLUMN IF NOT EXISTS "elenen_sayisi" INTEGER NOT NULL DEFAULT 0;

-- ---------------------------------------------------------------------------
-- 3) yaricap kolonu düşer — artık hiçbir kod yolu yazmıyor/okumuyor
-- ---------------------------------------------------------------------------

ALTER TABLE "musteri_bulma_arama" DROP COLUMN IF EXISTS "yaricap";
