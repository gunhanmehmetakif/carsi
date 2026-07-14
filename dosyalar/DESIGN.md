# KodBox — Tasarım Sistemi (DESIGN.md)

Çok-kiracılı (multi-tenant) B2B SaaS platformu için iki katmanlı tasarım sistemi.

Çekirdek vurgu rengi **KodBox logosundan** türetilmiştir: marka moru `#532468` (logodan örneklenmiştir, hafızadan tahmin değil). Nötr/kurumsal zemin korunur; mor yalnızca aksiyon noktalarında (buton, link, aktif durum, grafik) kullanılır.

> **İki katman, hiç karışmaz.**
> **Katman 1 — Core/Chrome:** Tüm panel arayüzü (platform_admin, tenant_admin, tenant_user). Renk/font/bileşen yapısı **sabit**, firma değiştiremez.
> **Katman 2 — Tenant-Branded Surface:** Modüllerin son kullanıcıya açılan yüzü (örn. QR menü). Firma yalnızca **sınırlı tema token'larını** override edebilir; yapı sabit kalır.

---

## 1. Genel Bakış & Tema Mimarisi

### 1.1 İki katmanın sorumluluğu

| | Katman 1 — Core (Chrome) | Katman 2 — Tenant-Branded Surface |
|---|---|---|
| **Kim görür?** | platform_admin, tenant_admin, tenant_user (panel) | Firmanın son müşterisi (misafir, anonim) |
| **Amaç** | Kurumsal, tutarlı yönetim deneyimi | Firmanın markasını taşıyan ürün yüzü |
| **Özelleştirme** | **Yok.** Tüm firmalar aynı çekirdeği görür (bilinçli ürün kararı) | **Sınırlı.** Sadece izinli token'lar |
| **Tema** | Light + Dark | Light (varsayılan); dark opsiyoneli firma tema token'ından türetilir |
| **Marka** | Yalnızca KodBox | Yalnızca firma (logo + renk) |

### 1.2 Token mimarisi — neyin sabit, neyin override edilebilir olduğu

Sistem üç token katmanından oluşur:

1. **Sabit Çekirdek Token'lar (Core tokens)** — Core panelin tamamı bunları kullanır. Firmaya **kapalı**.
2. **Sabit Yapı Token'ları (Structural tokens)** — Boşluk ölçeği, köşe yuvarlaklığı ölçeği, tipografi hiyerarşisi adımları, kontrast kuralları. **Her iki katmanda da sabit.** Tenant katmanında bile firma bunlara dokunamaz.
3. **Override Edilebilir Marka Token'ları (Brand tokens)** — Yalnızca Tenant-Branded Surface'de geçerli. Firma bu küçük seti değiştirir; gerisi otomatik türetilir.

### 1.3 Özet tablo — token bazında

| Token | Örnek değer | Katman | Override edilebilir mi? |
|---|---|---|---|
| `--core-bg`, `--core-surface`, `--core-fg` … | Bkz. §2 | Core | ❌ Sabit |
| `--core-accent` (marka moru — logodan) | `#532468` | Core | ❌ Sabit |
| `--font-display`, `--font-body` (Core) | Geist / Inter | Core | ❌ Sabit |
| `--space-*` (boşluk ölçeği) | 4 → 96 | Her ikisi | ❌ Sabit (yapısal) |
| `--radius-*` (köşe ölçeği) | 6 / 10 / 16 | Her ikisi | ❌ Sabit (yapısal) |
| Tipografi hiyerarşisi (adım/oran) | 12→32 ölçeği | Her ikisi | ❌ Sabit (yapısal) |
| Kontrast/okunabilirlik kuralları | WCAG AA | Her ikisi | ❌ Sabit (yapısal) |
| `--brand-primary` (firma ana rengi) | firma seçer | Tenant | ✅ **Evet** |
| `--brand-secondary` (opsiyonel) | firma seçer | Tenant | ✅ Evet (opsiyonel) |
| `--brand-logo` | firma yükler | Tenant | ✅ Evet |
| `--brand-font` (izinli listeden) | firma seçer | Tenant | ✅ Sınırlı (3-4 seçenek) |
| `--brand-on-primary` (vurgu üstü metin) | **otomatik hesaplanır** | Tenant | ⚙️ Türetilir (firma elle giremez) |

> **Kritik kural:** Firma `--brand-primary`'yi seçer; sistem `--brand-on-primary` (üstüne yazılacak metin rengi: siyah mı beyaz mı) ve hover/pressed varyantlarını **otomatik türetir**. Firma "kötü" bir renk seçse bile okunabilirlik bozulmaz (bkz. §10).

---

## 2. Renk Paleti — Core (Light / Dark)

Tüm renkler kesin hex. Kontrast oranları WCAG 2.1 relative-luminance formülüyle hesaplanmıştır; metin/zemin çiftleri için **AA (≥4.5:1 normal metin, ≥3:1 büyük metin/UI bileşeni)** hedeflenmiştir.

### 2.1 Core — Light tema

| Rol | Token | Hex | Notlar |
|---|---|---|---|
| Zemin (page) | `--core-bg` | `#F7F8FA` | Kemik beyazı / açık gri nötr |
| Yüzey (card/surface) | `--core-surface` | `#FFFFFF` | Kartlar, paneller, modal |
| Yüzey-2 (alt katman) | `--core-surface-2` | `#F1F3F6` | Tablo başlığı, input dolgusu |
| Birincil metin | `--core-fg` | `#1A1D21` | Başlık + gövde |
| İkincil / soluk metin | `--core-muted` | `#5B6470` | Açıklama, label, meta |
| Kenarlık | `--core-border` | `#E2E5EA` | Hairline ayraçlar, input border |
| Kenarlık-güçlü | `--core-border-strong` | `#CBD1DA` | Hover/focus ayrımı |
| **Birincil vurgu** | `--core-accent` | `#532468` | Buton, link, aktif durum (KodBox logo moru) |
| Birincil vurgu hover | `--core-accent-hover` | `#431D54` | |
| Birincil vurgu (canlı/grafik) | `--core-accent-bright` | `#7E3FA0` | Veri-viz, ikon, mid-ton mor |
| Birincil vurgu dolgu-zemin | `--core-accent-soft` | `#F3EBF8` | Aktif nav, seçili satır |
| **İkincil vurgu** | `--core-accent-2` | `#0F766E` | Grafik ikinci seri, sekonder sinyal |
| Başarı | `--core-success` | `#15803D` | |
| Başarı-soft | `--core-success-soft` | `#E7F6EC` | Badge zemini |
| Uyarı | `--core-warn` | `#B45309` | |
| Uyarı-soft | `--core-warn-soft` | `#FBF0E2` | Badge zemini |
| Hata / yıkıcı | `--core-danger` | `#DC2626` | |
| Hata-soft | `--core-danger-soft` | `#FCEBEB` | Badge zemini, input hata |

**Light kontrast doğrulaması**

| Çift | Oran | Sonuç |
|---|---|---|
| `--core-fg` `#1A1D21` / `--core-bg` `#F7F8FA` | **15.8:1** | ✅ AAA |
| `--core-fg` `#1A1D21` / `--core-surface` `#FFFFFF` | **16.9:1** | ✅ AAA |
| `--core-muted` `#5B6470` / `#FFFFFF` | **5.99:1** | ✅ AA |
| `--core-muted` `#5B6470` / `#F7F8FA` | **5.7:1** | ✅ AA |
| `--core-accent` `#532468` (metin) / `#FFFFFF` | **11.6:1** | ✅ AAA |
| Beyaz metin / `--core-accent` `#532468` (buton) | **11.6:1** | ✅ AAA |
| `--core-accent-bright` `#7E3FA0` (büyük metin/ikon) / `#FFFFFF` | **6.8:1** | ✅ AA |
| `--core-accent-2` `#0F766E` (metin) / `#FFFFFF` | **4.9:1** | ✅ AA |
| `--core-success` `#15803D` / `#FFFFFF` | **4.9:1** | ✅ AA |
| `--core-warn` `#B45309` / `#FFFFFF` | **5.0:1** | ✅ AA |
| `--core-danger` `#DC2626` / `#FFFFFF` | **4.83:1** | ✅ AA |

### 2.2 Core — Dark tema

| Rol | Token | Hex | Notlar |
|---|---|---|---|
| Zemin (page) | `--core-bg` | `#0F1115` | Saf siyah değil (vibrasyon önler) |
| Yüzey (card/surface) | `--core-surface` | `#181B21` | |
| Yüzey-2 (alt katman) | `--core-surface-2` | `#20242C` | Tablo başlığı, elevated |
| Birincil metin | `--core-fg` | `#E8EAED` | Saf beyaz değil |
| İkincil / soluk metin | `--core-muted` | `#9AA3AE` | |
| Kenarlık | `--core-border` | `#2A2F37` | Solid; alternatif `rgba(255,255,255,.08)` |
| Kenarlık-güçlü | `--core-border-strong` | `#3A414B` | |
| **Birincil vurgu** | `--core-accent` | `#C2A3E6` | Link/metin & aktif durum (parlatılmış lavanta-mor) |
| Birincil vurgu (buton dolgu) | `--core-accent-solid` | `#7E3FA0` | Üstüne beyaz metin |
| Birincil vurgu hover | `--core-accent-hover` | `#8E4FB0` | |
| Birincil vurgu dolgu-zemin | `--core-accent-soft` | `#251A33` | Aktif nav, seçili satır |
| **İkincil vurgu** | `--core-accent-2` | `#2DD4BF` | Grafik ikinci seri |
| Başarı | `--core-success` | `#4ADE80` | |
| Başarı-soft | `--core-success-soft` | `#13251A` | |
| Uyarı | `--core-warn` | `#FBBF24` | |
| Uyarı-soft | `--core-warn-soft` | `#2A2113` | |
| Hata / yıkıcı | `--core-danger` | `#F87171` | |
| Hata-soft | `--core-danger-soft` | `#2A1717` | |

**Dark kontrast doğrulaması**

| Çift | Oran | Sonuç |
|---|---|---|
| `--core-fg` `#E8EAED` / `--core-bg` `#0F1115` | **15.3:1** | ✅ AAA |
| `--core-fg` `#E8EAED` / `--core-surface` `#181B21` | **13.1:1** | ✅ AAA |
| `--core-muted` `#9AA3AE` / `#0F1115` | **7.4:1** | ✅ AA |
| `--core-muted` `#9AA3AE` / `#181B21` | **6.3:1** | ✅ AA |
| `--core-accent` `#C2A3E6` (link/metin) / `#0F1115` | **8.6:1** | ✅ AAA |
| `--core-accent` `#C2A3E6` / `#181B21` | **7.8:1** | ✅ AA |
| Beyaz metin / `--core-accent-solid` `#7E3FA0` (buton) | **6.8:1** | ✅ AA |
| `--core-success` `#4ADE80` / `#0F1115` | **11.8:1** | ✅ AAA |
| `--core-warn` `#FBBF24` / `#0F1115` | **11.5:1** | ✅ AAA |
| `--core-danger` `#F87171` / `#0F1115` | **7.0:1** | ✅ AA |

### 2.3 Rail — Sol navigasyon + mobil alt bar (her iki temada da koyu)

Sidebar (masaüstü, yüzen "rail") ve BottomNav (mobil, altta yüzen hap) **temadan bağımsız koyu** kalır —
Light/Dark toggle Core zemini değiştirir, rail değişmez (tasarım kararı: navigasyon her zaman
sabit bir kimlik taşısın). Bkz. `apps/web/src/app/globals.css`.

| Rol | Token | Light | Dark | Notlar |
|---|---|---|---|---|
| Rail zemini | `--rail-bg` | `#1A1420` | `#14121A` | Sidebar + BottomNav arka planı |
| Aktif ikon zemini | `--rail-active` | `rgba(126,63,160,.32)` | (aynı) | İkon-tile arkası, aktif öğe |
| Aktif ikon rengi | `--rail-ico` | `#C2A3E6` | (aynı) | |
| Pasif metin/ikon | `--rail-muted` | `rgba(255,255,255,.5)` | (aynı) | |
| Alt-seviye metin | `--rail-sub` | `rgba(255,255,255,.42)` | (aynı) | Akordeon alt link, footer label |
| Rail gölgesi | `--shadow-rail` | `0 20px 48px -12px rgba(26,20,32,.45)` | `0 20px 48px -12px rgba(0,0,0,.6)` | |
| Tooltip/pop gölgesi | `--shadow-pop` | `0 12px 32px rgba(16,24,40,.16)` | (aynı) | Daraltılmış rail tooltip'i |
| Rail köşe yarıçapı | `--r-rail` | `30px` | (aynı) | Yapısal — §7 ölçeğine ek, yalnız rail'e özel |

BottomNav'ın kayan aktif gösterge dairesi `#fff` (sabit, her iki temada), üzerindeki aktif ikon rengi
`--core-accent-bright` (`#7E3FA0` — iki temada da aynı, "solid" marka moru).

---

## 3. Renk Paleti — Tenant-Branded (override edilebilir token'lar + örnek)

Bu katmanda firma **sadece aşağıdaki token'ları** değiştirir. Geri kalan her şey (nötr zemin, metin, kenarlık, boşluk, köşe, tipografi yapısı) Core'dan miras alınan **sabit** değerlerdir — böylece her firma yüzeyi okunabilirlik açısından aynı garantiyi taşır.

### 3.1 Override edilebilir token seti (tam liste)

| Token | Açıklama | Override? | Kısıt |
|---|---|---|---|
| `--brand-primary` | Firmanın ana vurgu rengi (CTA, kategori başlığı vurgusu, fiyat vurgusu) | ✅ | HSL aralık kilidi (§10) |
| `--brand-secondary` | Opsiyonel ikinci vurgu (rozet, küçük detay) | ✅ (opsiyonel) | Aynı aralık kilidi |
| `--brand-logo` | Firma logosu (SVG/PNG) | ✅ | Maks. yükseklik sabit |
| `--brand-font` | İzinli listeden 1 font (§5) | ✅ | Sadece liste |

### 3.2 Sistemin **otomatik türettiği** (firmanın giremeyeceği) token'lar

| Token | Nasıl türetilir |
|---|---|
| `--brand-on-primary` | `--brand-primary` luminance'ına göre `#FFFFFF` veya `#101316` (>= 4.5:1 garanti) |
| `--brand-primary-hover` | `--brand-primary` %8 koyulaştırılır |
| `--brand-primary-pressed` | `--brand-primary` %14 koyulaştırılır |
| `--brand-primary-soft` | `--brand-primary` %92 açık zemin varyantı (kategori şeridi vb.) |
| `--brand-primary-text-safe` | Metin olarak kullanım için kontrast-düzeltilmiş varyant (gerekirse koyulaştırılır) |

### 3.3 Sabit (Core'dan miras) — Tenant katmanında değişmez

| Rol | Hex (Light yüz) | Not |
|---|---|---|
| Zemin | `#FFFFFF` | Misafir yüzünde temiz beyaz |
| Yüzey-2 | `#F5F6F8` | Bölüm zemini |
| Metin | `#16191D` | |
| Soluk metin | `#5B6470` | |
| Kenarlık | `#E4E7EC` | |

### 3.4 Örnek varsayılan palet — "Köşe Kafe" senaryosu

> ⚠️ **Bu yalnızca örnektir.** Gerçek değerler her firma tarafından panelden seçilir. Aşağıdaki, sıcak bir kafe markasının nasıl görüneceğini gösterir.

| Token | Örnek değer | Türetilen |
|---|---|---|
| `--brand-primary` | `#C2603F` (sıcak terracotta) | `--brand-on-primary` → `#FFFFFF` (kontrast 4.6:1 ✅) |
| `--brand-secondary` | `#3E6B5A` (zeytin yeşili) | rozet/detay |
| `--brand-primary-hover` | `#AC5436` | otomatik |
| `--brand-primary-soft` | `#F7ECE6` | kategori şeridi |

Terracotta üzerine beyaz metin = **4.6:1** ✅ AA (büyük metin/buton için fazlasıyla yeterli). Eğer firma daha açık bir terracotta seçseydi (örn. `#E08A6A`), sistem üst metni otomatik `#101316`'ya çevirirdi (bkz. §10).

---

## 4. Tipografi — Core

Yazılım arayüzlerinde kanıtlanmış, geniş ağırlık ailesine sahip, yüksek okunabilirlikli bir ikili:

- **Display / Başlık:** `Geist` — modern, geometrik-nötr, değişken ağırlıklı (Vercel, açık kaynak). Kurumsal ve "mühendislik" hissi verir.
- **Gövde / UI:** `Inter` — UI okunabilirliğinin altın standardı; küçük boyutlarda net.
- **Numerik / kod / ID:** `Geist Mono` (alternatif `JetBrains Mono`) — `font-variant-numeric: tabular-nums` ile tablo rakamları hizalı.

```css
--font-display: "Geist", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
--font-body:    "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif;
--font-mono:    "Geist Mono", "JetBrains Mono", ui-monospace, Menlo, monospace;
```

### 4.1 Boyut ölçeği & rol/ağırlık

| Rol | px / line-height | Font | Ağırlık | Letter-spacing |
|---|---|---|---|---|
| Display (boş durum başlığı, login) | 32 / 1.2 | Geist | 600 Semibold | -0.02em |
| H1 / Sayfa başlığı | 24 / 1.25 | Geist | 600 Semibold | -0.01em |
| H2 / Bölüm başlığı | 20 / 1.3 | Geist | 600 Semibold | -0.01em |
| H3 / Kart başlığı | 16 / 1.4 | Inter | 600 Semibold | 0 |
| Gövde (body) | 14 / 1.5 | Inter | 400 Regular | 0 |
| Gövde-güçlü | 14 / 1.5 | Inter | 500 Medium | 0 |
| UI label / buton / nav | 14 / 1.4 | Inter | 500 Medium | 0.005em |
| Small / yardımcı metin | 13 / 1.5 | Inter | 400 Regular | 0.01em |
| Caption / meta / tablo başlığı | 12 / 1.4 | Inter | 500 Medium | 0.02em |
| Overline / ALL CAPS etiket | 12 / 1.3 | Inter | 600 Semibold | **0.08em** |
| Numerik (stat değeri) | 24–32 | Geist Mono | 500 Medium | tabular-nums |

### 4.2 Üç-ağırlık disiplini
- **Read (400):** gövde metni
- **Emphasize (500):** UI label, nav, buton metni, vurgulu gövde
- **Announce (600):** başlıklar, stat değerleri
- 700+ neredeyse hiç kullanılmaz.

---

## 5. Tipografi — Tenant-Branded (izin verilen font listesi)

Firma serbest font **yükleyemez** (tutarlılık + performans + okunabilirlik garantisi). Önceden barındırılan, optimize edilmiş 4 seçenekten birini seçer:

| Seçenek | Karakter | Uygun marka tonu |
|---|---|---|
| **Inter** (varsayılan) | Nötr, çok-amaçlı | Genel, kurumsal |
| **Poppins** | Geometrik, yuvarlak, sıcak | Kafe, perakende, yaşam tarzı |
| **Nunito Sans** | Humanist, dostane | Sağlık, eğitim, hizmet |
| **Manrope** | Modern, teknik-temiz | Teknoloji, premium |

Kurallar (firma değiştiremez):
- Seçilen font yalnızca **gövde + başlık ailesi** olur; **tipografi hiyerarşisinin adımları, satır yükseklikleri ve letter-spacing kuralları Core'daki yapıdan miras alınır** (sabit).
- ALL CAPS etiketlerde 0.08em tracking kuralı her fontta zorunlu kalır.
- Mono (fiyat/rakam) her zaman sistem mono'su kalır — firma değiştiremez.

---

## 6. Boşluk Ölçeği

8px tabanlı (4px ara adımlı), her iki katmanda da **sabit**:

| Token | px |
|---|---|
| `--space-1` | 4 |
| `--space-2` | 8 |
| `--space-3` | 12 |
| `--space-4` | 16 |
| `--space-6` | 24 |
| `--space-8` | 32 |
| `--space-12` | 48 |
| `--space-16` | 64 |
| `--space-24` | 96 |

Kullanım yönlendirmesi: bileşen içi padding 8–16, kart padding 16–24, bölümler arası 32–48, sayfa kenar boşluğu 24 (mobil) → 48 (geniş).

---

## 7. Köşe Yuvarlaklığı Ölçeği

Kurumsal ciddiyet ↔ modern yumuşaklık dengesi. Her iki katmanda **sabit**:

| Token | px | Kullanım |
|---|---|---|
| `--radius-sm` | 6 | Buton, input, badge, küçük kontrol |
| `--radius-md` | 10 | Kart, panel, dropdown, toast |
| `--radius-lg` | 16 | Modal, sheet, drawer |
| `--radius-full` | 999 | Pill, avatar, durum noktası |

> Tenant firma bu ölçeği değiştiremez — "kötü" bir köşe seçimi marka yüzünü tutarsız yapmasın diye.

---

## 8. Bileşen Stili — Core Panel

Tüm bileşenler Light/Dark farkıyla. Üç kullanıcı tipi de **aynı** bileşenleri görür; sadece yetkiye göre farklı modüller listelenir.

### 8.1 Sol Navigasyon (Sidebar) — koyu "rail"

Masaüstü (`≥lg`): yüzen, yuvarlatılmış koyu rail — kabuğun geri kalanından `p-3`/`p-6` boşlukla ayrılır
(kart gibi "yüzer"), `bg-rail-bg`, `rounded-rail` (30px), `shadow-rail` (bkz. §2.3). Sabit sağ kenarlık
YOK artık (sıfır-boşluklu bitişik panel yerine yüzen kart).

- **Genişlik:** 264px ↔ 80px, üç tetikleyiciyle daralır: (1) footer'daki "Daralt/Genişlet" —
  tercih `localStorage` ile kalıcı; (2) masaüstü penceresi `lg`-`xl` arasına (1024-1280px)
  daralınca otomatik ikon-only (render-zamanlı, kalıcı tercihi değiştirmez, pencere genişleyince
  geri döner); (3) rail açıkken sayfanın **herhangi bir yerine** (dışarı) tıklanınca — istisnasız,
  "Genişlet" az önce basılmış olsa bile (bilinçli ürün kararı). Daraltılmışken yalnız ikon +
  hover'da tooltip.
- **Nav öğesi:** 50px yükseklik (daraltılmışken 52px), 44×44 ikon-tile (`--radius: 12px`), gap 14px,
  label 14/600.
- **Pasif öğe:** metin/ikon `--rail-muted`.
- **Hover:** zemin `rgba(255,255,255,.06)`, metin beyaz.
- **Aktif:** metin beyaz, ikon-tile zemini `--rail-active`, ikon rengi `--rail-ico`. Sol şerit
  indikatör YOK (Core panelin aksine — rail'de vurgu ikon-tile ile yapılır).
- **Akordeon (çok sayfalı modül/bölüm):** başlık = hub linki (ayrı kontrol) + ayrı chevron
  butonu (aç/kapa) — aynı kontrole "git" ve "aç/kapa" semantiğini yükleme (a11y). Alt liste: sol
  1.5px `rgba(255,255,255,.1)` kenarlık, girinti 34px, alt link 13.5/500 `--rail-sub` → aktifte
  zemin `--rail-active` + metin `--rail-ico` + 600.
- **Footer:** "Daralt/Genişlet" + "Çıkış" (ikon+label, daraltılmışken yalnız ikon+tooltip).
- Yetki ayrımı: `platform_admin` platform menüsünü görür; `tenant_user`/`tenant_admin` manifest
  modülleri (entitlement∩grant filtreli) + `tenant_admin` ek Kullanıcılar/Ayarlar/Oturumlar görür —
  görsel dil aynı, yalnız liste değişir (bkz. `@/lib/nav-groups`, tek kaynak).

**Mobil (`<lg`):** Sidebar tamamen gizlenir; yerine altta yüzen koyu hap **BottomNav** gelir —
`bg-rail-bg`, `rounded-full`, `shadow-rail`, sabit alt-orta (`fixed`). Kayan beyaz (`#fff`) aktif
gösterge dairesi (48px) aktif ikonun altına kayar (`transition: left`); öğeler sığmazsa bar
yatay kaydırılır (`overflow-x-auto`, scrollbar gizli). Yalnız üst-seviye öğeler; akordeonlu bir
öğeye dokununca modülün/bölümün **hub** sayfasına gidilir (alt sayfalara masaüstü rail'den ya da
modülün hub kartlarından erişilir).

### 8.2 Üst Bar (Topbar)
- Yükseklik 56px, zemin `--core-surface`, alt kenarlık `--core-border`.
- Sol: breadcrumb (`--core-muted` → aktif `--core-fg`). Sağ: tema toggle, bildirim zili (badge:
  `--core-danger` nokta), kullanıcı avatarı + rol etiketi (badge).
- Sticky; dark'ta alt kenarlık `rgba(255,255,255,.08)`.
- Mobil hamburger **yok** — mobil gezinme BottomNav'da (§8.1), Topbar'da açılacak bir drawer kalmadı.

### 8.3 Veri Tablosu
- Başlık satırı: zemin `--core-surface-2`, metin 12px caption, `--core-muted`, sıralanabilir kolonlarda hover'da ok ikonu belirir (aktif sıralamada `--core-accent`).
- Satır: 44px min yükseklik, alt hairline `--core-border`, **çizgili (zebra) YOK**.
- **Satır hover:** zemin `--core-surface-2` (light) / `#1E222A` (dark).
- Numerik kolonlar `--font-mono` + tabular-nums, sağa hizalı.
- **Boş durum:** satır yerine ortalanmış empty-state (§8.10).

### 8.4 İstatistik Kartı (Stat widget)
- `--core-surface`, `--radius-md`, 1px `--core-border`, gölge yok (dark'ta da yok; ayrım kenarlıkla).
- Yapı: 12px overline etiket (`--core-muted`) → 28–32px değer (Geist Mono, `--core-fg`) → trend satırı (↑ `--core-success` / ↓ `--core-danger`, yanında soluk karşılaştırma metni).
- **`ikon` (ops.)**: etiketin solunda 16px lucide ikonu, `strokeWidth 1.75`. Kimlik/tanım içindir (hangi metrik), süsleme değil — kart zaten kendi kutusundadır, ikon ayrı bir tile/zemin ALMAZ.
- **`sinyal` (ops.)** — `notr` (varsayılan) | `iyi` | `uyari`: metriğin **anlık durum tonu**. Yalnız **ikon + değer rengini** değiştirir (`notr` → `--core-fg` (ikon `--core-muted`), `iyi` → `--core-success`, `uyari` → `--core-warn`). Zemine, kenarlığa veya gölgeye **dokunmaz**.
- ⚠️ `sinyal` ile `trend` **ayrı kavramlardır, birbirinin yerine kullanılmaz**: `trend` bir **değişim yönü/miktarıdır** (geçen aya göre +%5 → trend satırı ve ok); `sinyal` ise **anlık durumdur** (bekleyen 3 çağrı var → dikkat). Bir metrik ikisini birden taşıyabilir. "Bekleyen çağrı > 0" bir **düşüş trendi değildir** — `sinyal: uyari`dir.
- ⚠️ Sol renkli border + radius kombinasyonu (AI-tile klişesi) **kullanılmaz**.

### 8.5 Durum Etiketi / Badge
- Pill (`--radius-full`), 12px/600, 0.02em tracking, soft zemin + koyu metin:

| Durum | Zemin | Metin |
|---|---|---|
| Aktif | `--core-success-soft` | `--core-success` |
| Beklemede | `--core-warn-soft` | `--core-warn` |
| Donduruldu | `--core-danger-soft` | `--core-danger` |
| Pasif/Taslak | `--core-surface-2` | `--core-muted` |

İsteğe bağlı 6px durum noktası (badge öncesi). Dark'ta soft zeminler §2.2'deki koyu varyantlar.

### 8.6 Buton Hiyerarşisi
| Tip | Light | Dark | Durum |
|---|---|---|---|
| **Primary** | zemin `--core-accent`, metin `#fff` | zemin `--core-accent-solid`, metin `#fff` | hover: `--core-accent-hover`; pressed: 1px iç-gölge; focus: 2px ring `--core-accent` %40 |
| **Secondary** | zemin `--core-surface`, 1px `--core-border`, metin `--core-fg` | zemin `--core-surface-2`, kenarlık `--core-border` | hover: zemin `--core-surface-2`, kenarlık `--core-border-strong` |
| **Ghost / tertiary** | şeffaf, metin `--core-accent` | şeffaf, metin `--core-accent` | hover: `--core-accent-soft` |
| **Destructive** | zemin `--core-danger`, metin `#fff` | zemin `#B91C1C`, metin `#fff` | yıkıcı işlemlerde onay modalı zorunlu |

Hepsi: yükseklik 36px (sm 28 / lg 44), `--radius-sm`, padding 12–16, label 14/500. Disabled: %45 opaklık + `cursor: not-allowed`.

### 8.7 Form Input + Hata
- Normal: zemin `--core-surface` (light) / `--core-surface-2` (dark), 1px `--core-border`, `--radius-sm`, yükseklik 36px, metin 14, placeholder `--core-muted`.
- **Focus:** kenarlık `--core-accent` + 2px ring `--core-accent` %30.
- **Hata:** kenarlık `--core-danger`, altında 13px `--core-danger` mesaj + 16px uyarı ikonu; input zemini `--core-danger-soft` (hafif).
- Label: 14/500 üstte; yardımcı metin 13 `--core-muted`. Zorunlu alan: `*` `--core-danger`.

### 8.8 Modal / Dialog
- Overlay: `rgba(15,17,21,.55)` (light) / `rgba(0,0,0,.65)` (dark), 2px blur.
- Panel: `--core-surface`, `--radius-lg`, maks-genişlik 480 (sm) / 640 (md), gölge `0 16px 48px rgba(16,24,40,.18)` (dark'ta `0 16px 48px rgba(0,0,0,.5)`).
- Yapı: başlık (H2) + kapat (×) → gövde → aksiyon footer (sağda primary, solunda/yanında secondary). Yıkıcı diyalogda primary yerine destructive.

### 8.9 Toast / Bildirim
- Sağ-alt yığın, `--core-surface`, `--radius-md`, 1px `--core-border`, gölge md, sol 4px durum şeridi (success/warn/danger/info=accent).
- 16px durum ikonu + 14/500 başlık + 13 `--core-muted` açıklama + kapat. Otomatik kapanma 5sn (yıkıcı/hata: kalıcı + manuel kapat).

### 8.10 Boş Durum (Empty State)
- Dikey ortalı: 40px monoline ikon (`--core-muted`) → H3 başlık (`--core-fg`) → 14 `--core-muted` açıklama (maks 48ch) → primary CTA.
- ⚠️ Stok illüstrasyon / hand-drawn SVG insan **kullanılmaz**; nötr geometrik veya tek ikon. Gerçek veri yoksa "—" dürüst yer tutucu.

---

## 9. Bileşen Stili — Tenant-Branded Yüz (Örnek: QR Menü)

Misafirin gördüğü ekran. Her bileşende **hangi parçanın `--brand-*` token'ından renk aldığı**, hangisinin **sabit** kaldığı açıkça işaretli.

### 9.1 Ürün Kartı
| Parça | Kaynak |
|---|---|
| Kart zemini, kenarlık, köşe (`--radius-md`), iç boşluk | 🔒 **Sabit** (Core nötr + yapısal token) |
| Ürün adı (16/600), açıklama (14 `--core-muted`) | 🔒 Sabit tipografi/metin rengi |
| Görsel alanı oranı/köşesi | 🔒 Sabit |
| "Yeni" / "Tükendi" rozeti zemini | 🎨 `--brand-secondary` (varsa) / aksi halde sabit nötr |
| Seçili/eklendi durumunda kenarlık vurgusu | 🎨 `--brand-primary` |

### 9.2 Kategori Başlığı
| Parça | Kaynak |
|---|---|
| Başlık metni (20/600), tracking, boşluk | 🔒 Sabit |
| Alt çizgi / sol aksan şeridi | 🎨 `--brand-primary` |
| Aktif kategori (sticky sekme) zemini | 🎨 `--brand-primary-soft`, metin `--brand-primary-text-safe` |

### 9.3 Fiyat Etiketi
| Parça | Kaynak |
|---|---|
| Rakam fontu (mono, tabular-nums), hizalama | 🔒 **Sabit** (her firmada okunaklı kalsın) |
| Fiyat rengi | 🎨 `--brand-primary-text-safe` (kontrast-güvenli varyant) |
| Para birimi/üstü-çizili eski fiyat | 🔒 Sabit `--core-muted` |

### 9.4 Birincil Aksiyon Butonu (örn. "Garson Çağır")
| Parça | Kaynak |
|---|---|
| Buton zemini | 🎨 `--brand-primary` |
| Buton metni | ⚙️ `--brand-on-primary` (otomatik siyah/beyaz) |
| Hover/pressed | ⚙️ `--brand-primary-hover` / `-pressed` (türetilmiş) |
| Yükseklik (44px min), köşe (`--radius-sm`), padding, font/ağırlık | 🔒 **Sabit** |
| Yükleniyor/başarı durumu animasyonu | 🔒 Sabit davranış |

> **Özet kural:** Tenant yüzünde renk firmanın; **boyut, boşluk, köşe, tipografi yapısı, kontrast ve hit-target (≥44px) her zaman KodBox'ın** — firma bunları bozamaz.

---

## 10. Erişilebilirlik Notları (WCAG AA)

Her iki katman WCAG 2.1 AA hedefler: normal metin ≥4.5:1, büyük metin (≥18px veya ≥14px bold) ve UI bileşeni ≥3:1.

### 10.1 Core
- §2.1 / §2.2 tablolarındaki tüm metin/zemin çiftleri AA'yı geçer (çoğu AAA).
- Focus görünürlüğü: tüm interaktif öğelerde 2px görünür ring (klavye navigasyonu). Renge ek olarak ikon/şekil ile sinyal (renk-körü güvenli): durum badge'lerinde renk + metin + opsiyonel nokta.
- Saf siyah/beyaz zemin kullanılmaz (vibrasyon/yorgunluk önlemi).

### 10.2 Tenant-Branded — firma "kötü" renk seçerse koruma mekanizması

Üç katmanlı güvenlik:

1. **İzin verilen renk aralığı (input kilidi):** Firma renk seçicide yalnızca belirli HSL aralığından seçebilir — aşırı açık (L > %82) veya aşırı düşük doygunluk gri tonları, beyaz zemine yakın "görünmez" renkler engellenir. Seçici, geçersiz bölgeyi gri/kilitli gösterir.
2. **Otomatik üst-metin (`--brand-on-primary`):** Sistem `--brand-primary` luminance'ını ölçer; eşik (≈0.45 relative luminance) üstündeyse metni `#101316`, altındaysa `#FFFFFF` yapar → buton metni daima ≥4.5:1.
3. **Kontrast-güvenli metin varyantı (`--brand-primary-text-safe`):** Marka rengi **metin** olarak (fiyat, link, kategori vurgusu) beyaz/açık zemine düşeceği zaman ayrı bir varyant türetilir: oran 4.5:1'in altındaysa renk adım adım koyulaştırılır; dolgu (buton zemini) için ise orijinal canlı renk korunur. Yani "canlı renk = dolgu, koyulaştırılmış = metin" ayrımı otomatiktir.
- Logo: minimum dokunma/tıklama hedefi ve maks yükseklik sabit; alt-metin (alt text) firma tarafından zorunlu alan.
- Tüm aksiyon hedefleri ≥44px (misafir çoğunlukla mobil/dokunma).

---

## 11. Ton Notu

**Core panel — "kurumsal, güvenilir, gösterişsiz ama modern":**
KodBox paneli işini sessizce yapan bir araçtır; dikkat kendine değil veriye gider. Nötr zeminler ve logodan gelen tek bir marka moru vurgu, üç kullanıcı tipinin de aynı sakin, öngörülebilir ve profesyonel deneyimi yaşamasını sağlar. Modernlik gradient ya da süslemeyle değil; net tipografi, ölçülü boşluk ve tutarlı bileşenlerle gelir.

**Tenant-branded yüz — "firmanın atmosferi + KodBox'ın standardı":**
Misafir gördüğü ekranda kafenin, kliniğin ya da mağazanın kendi sıcaklığını hissetmeli — renk ve logo o markaya ait. Ama deneyimin omurgası (okunabilirlik, hizalama, dokunma hedefleri, kontrast) görünmez biçimde KodBox tarafından garanti edilir. Firma markasını giydirir; KodBox ürünün her zaman çalışır, erişilebilir ve net kalmasını sağlar.
