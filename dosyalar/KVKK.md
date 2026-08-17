# KVKK.md — Kişisel Veri Koruma Uyum Takibi (platform geneli)

> Bu dosya `CLAUDE.md` §0 kaynak doğruluk hiyerarşisinin bir parçasıdır. Kişisel veri
> (PII) işleyen **her modül** — yalnızca Randevu değil, `hassasAlanlar` ilan eden her
> mevcut/gelecek modül — canlıya çıkmadan önce buradaki açık maddelere bakmalı.
>
> Buradaki maddeler ilk kez Randevu modülü R5 fazında (bkz. `progress-randevu.md`)
> gündeme geldi, ama **modülden bağımsız, platform genelinde geçerli** hukuki/mimari
> kararlardır — bu yüzden randevu'nun kendi progress dosyasından buraya taşındı.

---

## Durum (2026-08-16, akşam) — 8 maddenin de KARARI VERİLDİ

Bu dosya artık **"ne açık"** sorusunu cevaplar; **"nasıl kapatılıyor"** sorusunun cevabı
**`prd-kvkk.md`**'dedir (kurucu onayı: *"tavsiyelerini uygula, doğru bir mimari istiyorum,
gerekirse büyük değişikliklere hazırım"* — 2026-08-16).

**Deploy-blocking devam ediyor:** karar verilmiş olması maddeyi kapatmaz — kapanma,
`prd-kvkk.md`'deki ilgili fazın kabul kriteri geçtiğinde olur.

| # | Madde | Karar | Faz | Durum |
|---|---|---|---|---|
| 1 | Retention (saklama süresi) | K1 — **firma ayarlar**, platform varsayılan + min/max sınır | K4 | [ ] |
| 2 | Purge job | K2/K3 — varsayılan **anonimleştirme**; `kvkk-purge` core job'ı, modüller provider ile bağlanır | K4 | [ ] |
| 3 | Tek müşteri (veri sahibi) erişim/silme | K4/K5 — **panelden yönetilen talep dosyası**, public self-servis yüzey yok | K5 | [ ] |
| 4 | DPA + veri işleyen açıklaması | K15 — hukuki paket; sistem saklama süresini metne otomatik yazar | K6 | [ ] |
| 5 | audit_log retention + içindeki PII | K9/K10 — audit'te düz PII **yasak** (ret sebebi şifreli kolona); `ip` 90 gün, satır 730 gün | K1 | [ ] |
| 6 | PII okuma logu | K6/K7 — **maskeleme + yalnız maskesiz erişimin loglanması** (tek çözüm, iki bulgu) | K2 | [ ] |
| 7 | Firmanın kendi denetim kaydına erişimi | K8 — `GET /firma/audit-log` + "İşlem Geçmişi" ekranı | K1 | [ ] |
| 8 | Turnstile'a yurt dışı IP aktarımı | K12 — `remoteip` gönderilmez; aydınlatmada yine anılır | K0 | 🔷 **kod tamam** (2026-08-16); aydınlatma metni maddesi K6'da |

> **Kod-seviyesi denetim (2026-08-16):** Randevu modülü baştan sona okundu; ne
> yapıldığı, kimin neyi gördüğü, neyin loglandığı ve 13 bulgu
> **`KVKK-RANDEVU-DENETIM.md`**'de. Özet: teknik katman (şifreleme, rıza sürümleme,
> RLS, yazma audit'i) sağlam; **yaşam döngüsü ve hukuki katman** eksik — randevu kaydı
> hiç silinmiyor, veri sahibi talebi için yüzey yok, DPA yok.
>
> **Mimari duruş (2026-08-16):** KVKK bir modül özelliği değil, **`core/kvkk` katmanıdır**.
> Modüller `ModulKvkkProvider` ile bağlanır; `hassasAlanlar` ilan eden bir modül KVKK
> sağlayıcısı ve saklama kategorileri bildirmeden **boot edemez**. Böylece "yeni modül
> KVKK'yı unutmasın" kuralı checklist'e değil, koda emanet edilir.

---

## Açık Maddeler

### 1. Retention (saklama süresi)
- **Soru:** PII içeren kayıtlar (örn. randevu kaydı) ve audit log ne kadar süre
  saklanır, süre dolunca ne olur? Hangi veri kategorisi (aktif/tamamlanan/iptal
  edilen kayıt, audit log) için ayrı süre mi, tek süre mi?
- **Kod gerçeği (2026-08-16):** Randevu kaydı **hiç silinmiyor** — iptal yalnız
  `durum='iptal'` yapar; `randevu` tablosuna `deleted_at` yazan tek bir kod yolu yok.
  Karşılaştırma: `notification` 90 gün, `trash_item` 30 gün (DEPLOY.md §6) — yani
  platformda desen var, randevu bu desene bağlanmamış.
- **Durum:** [ ] açık — somut değer henüz kararlaştırılmadı.

### 2. Purge job
- **Soru:** Retention süresi dolan veri nasıl temizlenir? Hard delete mi, hangi
  tablo(lar) kapsar, otomatik cron/scheduled job mu yoksa manuel tetiklenen bir
  süper admin işlemi mi?
- **Ek soru (2026-08-16):** Silme mi, **anonimleştirme** mi? Randevu raporları
  (`/randevu/rapor`) agregat sayılara dayanıyor; hard delete geçmiş raporları
  değiştirir, PII alanlarını boşaltmak (anonimleştirme) değiştirmez.
- **Durum:** [ ] açık — tasarım henüz yok. Uygulanacak desen hazır:
  `NotificationPurgeProcessor` (BullMQ Queue+Worker+repeat, tenant başına RLS'li).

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
- **Ek (2026-08-16):** DPA'nın **alt-işleyen** listesi de eksik — barındırma (VPS),
  R2 (dosya) ve **Cloudflare Turnstile** (ziyaretçi IP'si `siteverify`'a gönderiliyor,
  bkz. madde 8).
- **Durum:** [ ] açık.

### 5. Denetim kaydı (audit_log) saklama süresi ve içindeki PII
- **Soru:** `audit_log` append-only ve bugün **hiç temizlenmiyor**; içinde ziyaretçi
  **IP adresleri** var. Ne kadar saklanır? Firma silinince (crypto-shred) audit
  kayıtları PII taşımaya devam eder mi?
- **Kod gerçeği:** Randevu reddetme sebebi **düz metin** olarak `audit_log.new_value`'ya
  yazılıyor (`randevu.service.ts:1401`) — bu `SECURITY.md` §13.5'in *"PII asla audit_log'a
  düz metin yazılmaz"* kuralına aykırı ve crypto-shredding kapsamı dışında kalıyor.
  Ayrıca **her public API isteği** (GET dahil) bir audit satırı + ziyaretçi IP'si üretiyor
  (`public/api-key.guard.ts:64`).
- **Durum:** [ ] açık — hem retention değeri hem de "hangi veri audit'e girer" politikası
  kararlaştırılmalı.

### 6. PII okuma (erişim) logu
- **Soru:** Kimin hangi kişinin telefonunu/notunu **görüntülediği** loglanacak mı?
  Bugün yalnız yazma işlemleri loglanıyor; bir ihlal şüphesinde "hangi kayıtlara
  erişildi" sorusu cevaplanamıyor.
- **Denge:** Her liste görüntülemesini loglamak audit hacmini patlatır; muhtemel orta yol
  yalnız **detay/tam-telefon** erişimini loglamak.
- **Durum:** [ ] açık — platform geneli desen kararı (PII işleyen her modülü bağlar).
- **Emsal (2026-08-17):** Randevu **n8n/otomasyon yüzeyi** (prd-randevu-n8n.md §7.2) bu deseni
  ilk kez **birinci sınıf** uyguladı: PII döndüren her n8n erişimi (`ara`/`olustur`/`iptal`/
  `gun_blokla`) `audit_log`'a zengin `meta` ile yazılır — **kim** (yetkili telefon hmac + ad),
  **ne zaman**, **ne** (arama tipi + parametreleri; ham telefon değil, yalnız hmac), **hangi veri**
  (dönen/etkilenen randevu id'leri + adet). `randevu.n8n.<op>` action önekiyle filtrelenebilir.
  Bu, "orta yol"un çalışan bir örneğidir; platform-geneli karar buradan genellenebilir.

### 7. Veri sorumlusunun kendi denetim kaydına erişimi
- **Soru:** KVKK'da veri sorumlusu **firmadır**; ama `GET /audit-log` yalnız
  `platform_admin`'e açık (`audit-log.controller.ts:19`). Firma kendi işlem geçmişini
  göremiyor. Firmaya kendi tenant'ıyla sınırlı bir denetim görünümü açılacak mı?
- **Durum:** [ ] açık — yeni uç gerektirir, `BACKEND.md`'de tanımlı değil.

### 8. Yurt dışına aktarım (KVKK m.9) — Cloudflare Turnstile
- **Soru:** Public randevu formunda bot koruması için ziyaretçinin **IP adresi**
  Cloudflare `siteverify` uç noktasına gönderiliyor (`turnstile.service.ts:37`,
  `remoteip`). Bu bir yurt dışı aktarımdır; aydınlatma metninde ve DPA alt-işleyen
  listesinde yer almalı. Alternatif: `remoteip` parametresini hiç göndermemek
  (doğrulama zayıflar ama aktarım ortadan kalkar).
- **Durum:** [ ] açık.

---

## Etki alanı

Bu 8 madde **modülden bağımsızdır**; ama ilk somut ihtiyaç Randevu modülünde ortaya
çıktı çünkü ilk kez gerçek üçüncü-taraf PII (hasta/müşteri telefon/ad-soyad) işleyen
modül o. Randevu'nun **deploy'u bu maddeler kapanmadan yapılmamalı** (kullanıcı kararı).

Gelecekte PII işleyen (manifestinde `hassasAlanlar` ilan eden) her yeni modül, bu
dosyayı `MODULE-STANDARD.md` checklist'ine **ek olarak** kontrol etmeli — yeni bir
modül bu maddeleri tekrar açık bırakmamalı, var olan platform kararına uymalı.

**Modüle özel bulgular burada değil:** Bir modülün kendi kod-seviyesi KVKK bulguları
(erişim matrisi, hangi alan şifreli, hangi işlem loglanıyor) o modülün denetim
raporunda yaşar — Randevu için `KVKK-RANDEVU-DENETIM.md`. Bu dosya yalnız **platform
kararı gerektiren** maddeleri taşır.

---

## İlgili dokümanlar
- **`prd-kvkk.md` — bu dosyadaki maddelerin nasıl kapatılacağını tanımlayan uygulama
  sözleşmesi** (15 kilit karar K1–K15, `core/kvkk` mimarisi, veri modeli, uçlar, K0–K6 fazları).
- `KVKK-RANDEVU-DENETIM.md` — Randevu modülünün kod-seviyesi KVKK denetimi
  (veri envanteri · erişim matrisi · audit kapsamı · 13 bulgu · yol haritası).
- `SECURITY.md` §12 (KVKK genel ilkeler — veri işleyen/veri sorumlusu ilişkisi) ve
  §13 (kripto mimarisi, crypto-shredding).
- `progress-randevu.md` — R5 "Hukuki açık borçlar" maddesinin bu dosyaya taşındığı yer.

---

## Değişiklik Günlüğü
- **2026-08-16 (akşam)** — **8 maddenin de kararı verildi** (kurucu onayı: "tavsiyelerini
  uygula, doğru bir mimari istiyorum, büyük değişikliklere hazırım"). Kararlar ve uygulama
  planı yeni **`prd-kvkk.md`**'ye yazıldı; bu dosya "ne açık" takibi olarak kaldı, her
  maddeye karar + faz eşlemesi eklendi. Temel duruş: KVKK randevuya özel yamalarla değil,
  `core/kvkk` katmanı + `ModulKvkkProvider` sözleşmesiyle çözülür (sohbet modülü de aynı
  altyapıya bağlanacak). Maddeler **kapanmadı** — kapanma ilgili fazın kabul kriteri
  geçtiğinde olur.
- **2026-08-16** — Randevu modülü kod-seviyesi KVKK denetimi yapıldı
  (`KVKK-RANDEVU-DENETIM.md`). Denetimden çıkan **4 yeni platform-geneli açık madde**
  eklendi: #5 audit_log retention + içindeki PII (reddetme sebebi düz metin, her public
  GET'te ziyaretçi IP'si), #6 PII okuma logu, #7 veri sorumlusunun kendi denetim kaydına
  erişimi, #8 Turnstile'a yurt dışı IP aktarımı. Madde 1 ve 2'ye kod gerçeği notları
  düşüldü (randevu kaydı hiç silinmiyor; anonimleştirme vs. hard delete sorusu).
  Karar alınmadı, kod değiştirilmedi.
- **2026-07-21** — Dosya oluşturuldu. Randevu R5'te tespit edilen 4 hukuki açık madde
  (retention / purge job / tek-müşteri erişim-silme / DPA) buraya, platform-geneli bir
  takip dosyasına taşındı; `CLAUDE.md` §0 hiyerarşisine eklendi. Kullanıcı kararı:
  "sonra ilgileneceğiz" — hiçbir madde bu oturumda kapatılmadı.
