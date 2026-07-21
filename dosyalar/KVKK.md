# KVKK.md — Kişisel Veri Koruma Uyum Takibi (platform geneli)

> Bu dosya `CLAUDE.md` §0 kaynak doğruluk hiyerarşisinin bir parçasıdır. Kişisel veri
> (PII) işleyen **her modül** — yalnızca Randevu değil, `hassasAlanlar` ilan eden her
> mevcut/gelecek modül — canlıya çıkmadan önce buradaki açık maddelere bakmalı.
>
> Buradaki maddeler ilk kez Randevu modülü R5 fazında (bkz. `progress-randevu.md`)
> gündeme geldi, ama **modülden bağımsız, platform genelinde geçerli** hukuki/mimari
> kararlardır — bu yüzden randevu'nun kendi progress dosyasından buraya taşındı.

---

## Durum (2026-07-21)

Aşağıdaki **4 madde de AÇIK** — kullanıcı kararı: "sonra ilgileneceğiz", bu oturumda
hiçbiri kapatılmadı. **Deploy-blocking**: PII işleyen herhangi bir modül (Randevu dahil)
prod'a çıkmadan önce bu dosyadaki maddeler tek tek kapatılmalı.

---

## Açık Maddeler

### 1. Retention (saklama süresi)
- **Soru:** PII içeren kayıtlar (örn. randevu kaydı) ve audit log ne kadar süre
  saklanır, süre dolunca ne olur? Hangi veri kategorisi (aktif/tamamlanan/iptal
  edilen kayıt, audit log) için ayrı süre mi, tek süre mi?
- **Durum:** [ ] açık — somut değer henüz kararlaştırılmadı.

### 2. Purge job
- **Soru:** Retention süresi dolan veri nasıl temizlenir? Hard delete mi, hangi
  tablo(lar) kapsar, otomatik cron/scheduled job mu yoksa manuel tetiklenen bir
  süper admin işlemi mi?
- **Durum:** [ ] açık — tasarım henüz yok.

### 3. Tek müşteri (veri sahibi) erişim/silme talebi
- **Soru:** Bir firmanın müşterisi ("veri sahibi" — örn. randevu alan hasta) kendi
  verisinin kendisine gösterilmesini veya silinmesini istediğinde süreç nedir?
  Hangi yüzeyden tetiklenir (panelde tenant_admin'e bir uç mu, yoksa destek/manuel
  süreç mi)?
- **Not:** Şu an yalnız **firma bazlı** crypto-shred var (bkz. `SECURITY.md` §13.5 —
  firma hard-delete edilince DEK imha edilir, tüm PII O(1) okunamaz olur). **Tek bir
  müşterinin tek kaydı** düzeyinde bir erişim/silme akışı yok.
- **Durum:** [ ] açık.

### 4. DPA + veri işleyen açıklaması
- **Soru:** Firma (veri sorumlusu) ile KodBox (veri işleyen) arasındaki ilişkiyi
  tanımlayan yazılı veri işleme sözleşmesi (DPA) ve aydınlatma metnindeki veri işleyen
  açıklaması. **Bu hukuki bir belge** — kodla çözülecek bir madde değil.
- **Not:** `SECURITY.md` §12'de zaten "AÇIK BORÇ" olarak işaretli; şifrelemenin tek
  başına bu hukuki yükümlülüğü karşılamadığı orada da not düşülmüş.
- **Durum:** [ ] açık.

---

## Etki alanı

Bu 4 madde **modülden bağımsızdır**; ama ilk somut ihtiyaç Randevu modülünde ortaya
çıktı çünkü ilk kez gerçek üçüncü-taraf PII (hasta/müşteri telefon/ad-soyad) işleyen
modül o. Randevu'nun **deploy'u bu maddeler kapanmadan yapılmamalı** (kullanıcı kararı).

Gelecekte PII işleyen (manifestinde `hassasAlanlar` ilan eden) her yeni modül, bu
dosyayı `MODULE-STANDARD.md` checklist'ine **ek olarak** kontrol etmeli — yeni bir
modül bu 4 maddeyi tekrar açık bırakmamalı, var olan platform kararına uymalı.

---

## İlgili dokümanlar
- `SECURITY.md` §12 (KVKK genel ilkeler — veri işleyen/veri sorumlusu ilişkisi) ve
  §13 (kripto mimarisi, crypto-shredding).
- `progress-randevu.md` — R5 "Hukuki açık borçlar" maddesinin bu dosyaya taşındığı yer.

---

## Değişiklik Günlüğü
- **2026-07-21** — Dosya oluşturuldu. Randevu R5'te tespit edilen 4 hukuki açık madde
  (retention / purge job / tek-müşteri erişim-silme / DPA) buraya, platform-geneli bir
  takip dosyasına taşındı; `CLAUDE.md` §0 hiyerarşisine eklendi. Kullanıcı kararı:
  "sonra ilgileneceğiz" — hiçbir madde bu oturumda kapatılmadı.
