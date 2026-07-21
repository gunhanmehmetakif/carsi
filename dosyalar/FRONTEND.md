# Kodbox — Frontend Spesifikasyonu (FRONTEND.md)

> Sürüm: 1.3 · Tarih: 2026-07-20 · Durum: Onay için taslak
>
> Revizyon 1.3: §6.B.5.1 Firma — Modül Detayı'na opsiyonel **4. sekme "API'ler"** eklendi
> (MODULE-STANDARD §1.19 "Modül Dış API'leri") — modül manifestinde `firmaModulApiler`
> ilan ediyorsa görünür, etmiyorsa (çoğu modül) sekme hiç render edilmez. Randevu ilk
> tüketici (Public Randevu API — R4).
>
> Revizyon 1.2: **Bildirim Çekirdek Servisi** (CORE) frontend'i eklendi — `NotificationProvider` + `NotificationBell` (Topbar) + `/bildirimler` sayfası (standart iskelet) + ses unlock (AudioContext) + Web Push abonelik UI (bkz. §3, §4.11, §6.C.7, §8). Garson çağrı sesi artık uygulama-geneli (bkz. §6.D.5).
>
> Revizyon 1.1 (doküman denetimi düzeltmeleri): slug-kontrol çağrısı tam API path'i ile gösterildi (`/api/v1/firmalar/slug-kontrol`); §3.1'e modül yüzey eşleme referansı (MODULE-STANDARD §1.13) eklendi.
>
> Bu belge **sayfa sayfa** frontend yapısını ve frontend teknik kararlarını tanımlar. Üç belge birbirini tamamlar:
> - **prd.md** → *ne* yapılacak (ürün kararı, modüller, yetki modeli, URL/domain mimarisi).
> - **DESIGN.md** → *nasıl görünecek* (renk, font, boşluk, bileşen stilleri, iki katman).
> - **FRONTEND.md** (bu belge) → *her sayfada ne olacak* (bölgeler, bileşenler, durumlar, akışlar) + *frontend teknik stack*.

---

## 1. Genel Bakış & Belgeler Arası İlişki

Kodbox tek bir **Next.js (App Router)** uygulamasıdır; `Host` bilgisine göre dallanır:

| Yüzey | Domain | Katman (DESIGN.md) | Kim |
|---|---|---|---|
| Firma paneli | `my.kodbox.com.tr/` | Katman 1 — Core | tenant_admin, tenant_user |
| Platform paneli | `my.kodbox.com.tr/admin` | Katman 1 — Core | platform_admin |
| Misafir yüzey | `{firmaSlug}.kodbox.com.tr/...` | Katman 2 — Tenant-Branded | Anonim misafir |

> **Katman 1 (Core):** Sabit kurumsal tasarım; firma değiştiremez. Tüm panel.
> **Katman 2 (Tenant-Branded):** Firma `--brand-*` token'larını override eder; yapı sabit. Misafir yüzeyler.

Bu belgedeki **her sayfa** şu kalıpla anlatılır:
**Amaç · Erişim (rol/entitlement/grant) · Bölgeler · Bileşenler · Aksiyonlar (+yetki kapısı) · Durumlar (loading/empty/error) · Realtime · ASCII wireframe.**

---

## 2. Frontend Teknik Stack & Kararlar

| Katman | Seçim | Neden |
|---|---|---|
| Framework | **Next.js (App Router)** + TypeScript | RSC + CSR karışımı, route grupları, middleware ile host→tenant çözümleme; PWA. |
| Bileşen temeli | **shadcn/ui** (Radix primitives) | Kod projeye kopyalanır → DESIGN.md token'larına birebir uydurulur; erişilebilirlik hazır. |
| Styling | **Tailwind CSS + CSS değişkenleri** | DESIGN.md zaten `--core-*`/`--brand-*` CSS var ile yazılı; Tailwind theme bunlara bağlanır; light/dark + brand override temiz. |
| Sunucu verisi | **TanStack Query** | Cache, otomatik invalidation, realtime ile cache senkronizasyonu, retry. |
| Formlar | **react-hook-form + zod** | Performanslı form + tip-güvenli doğrulama; sunucu hata eşleme. |
| Global durum | **Zustand** | Hafif; tema, oturum/ability snapshot, UI state (sidebar açık/kapalı, modal). |
| Realtime | **socket.io-client** | Tek bağlantı provider'ı; firma odası; sayfa bazlı abonelik. |
| İkonlar | **lucide-react** | 18px monoline, `currentColor` (DESIGN.md §8.1 ile uyumlu). |
| Tablo | **TanStack Table** (headless) + shadcn tablo stili | Sıralama/filtre/sayfalama; DESIGN.md §8.3 görünümü. |
| Bildirim | **sonner** (shadcn toast) | DESIGN.md §8.9 toast deseni. |
| QR üretimi | `qrcode` (client) / sunucu PNG | Masa QR kodları. |

### 2.1 Render stratejisi
- **Panel (`my.`):** Auth gerektirir; ağırlıklı **client component** + TanStack Query. Statik kabuk RSC, veri client. SEO gereksiz.
- **Misafir (`{slug}.`):** **SSR/ISR** — ilk yük hızlı (DESIGN/PRD hedefi: <2 sn 3G), paylaşılabilir, menü içeriği cache'lenebilir (firma yayını değişince revalidate).

### 2.2 Config yüzeyi (env)
`NEXT_PUBLIC_API_BASE`, `NEXT_PUBLIC_SOCKET_URL`, `NEXT_PUBLIC_R2_PUBLIC_BASE`, `NEXT_PUBLIC_APP_DOMAIN` (`kodbox.com.tr`), `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (Web Push — bkz. §4.11), build sürüm/ID (cache invalidation için). Sırlar asla client'a gömülmez (prd.md NFR).

---

## 3. Klasör & Bileşen Organizasyonu (manifest-driven)

```
src/
├── app/
│   ├── (auth)/                 # giris, sifremi-unuttum, sifre-sifirla, kurulum
│   ├── (admin)/admin/          # platform paneli
│   ├── (panel)/                # firma paneli (tenant kök /)
│   ├── (hesap)/hesap/          # profil, guvenlik, oturumlar
│   ├── (public)/               # misafir ({slug}. host'tan çözülür)
│   └── layout.tsx              # kök: providers (Query, Theme, Socket, Toaster)
│
│   (panel) route ağacına ek: ├── bildirimler/   # /bildirimler — tam liste sayfası
│
├── components/
│   ├── ui/                     # shadcn primitives (button, input, dialog, table…)
│   └── core/                   # panel kabukları: Sidebar, Topbar, PageHeader,
│                               #   DataTable, StatCard, EmptyState, ConfirmDialog,
│                               #   TwoFADialog, BrandThemeProvider, NotificationBell
│
├── lib/
│   ├── api/                    # fetch client (refresh akışı), endpoint sarmalayıcılar
│   ├── query/                  # queryKeys, query/mutation hook'ları
│   ├── ability/                # useAbility, can(), efektif yetki tipi
│   ├── socket/                 # SocketProvider, useRealtime(event)
│   ├── auth/                   # oturum store, token yönetimi
│   ├── host/                   # host→tenant çözümleme yardımcıları
│   ├── notifications/          # NotificationProvider, useNotifications, ses (AudioContext unlock)
│   └── version/                # build sürüm kontrolü + SW güncelleme
│
├── modules/
│   ├── qr-menu/                # manifest + sayfalar + bileşenler + misafir yüzü
│   └── duyuru/                 # manifest + sayfalar + bileşenler
│
└── middleware.ts               # host çözümleme + auth guard + role redirect
```

### 3.1 Modül manifesti — frontend kısmı (özet)
> **Yüzey adlandırması:** Modülün `id`'si (`qr`), panel route öneki (`/qr-menu`) ve API öneki (`/qr`) farklı olabilir — kanonik eşleme tablosu `MODULE-STANDARD.md` §1.13'tedir. Panel route'larını API path'i ile karıştırma.

Her modül manifesti frontend için şunları ilan eder (çatıya dokunmadan kayıt):

```ts
{
  id: "qr",
  ad: "QR Menü",
  ikon: "qr-code",
  sidebar: {                      // tek sayfa → düz link; >1 → açılır grup
    tip: "grup",
    // Modülün ANA SAYFASI (hub) — grup modüllerde zorunlu (MODULE-STANDARD §1.18).
    // Sidebar'da grup BAŞLIĞININ kendisidir: tıklanınca hem hub'a gider hem grubu
    // açar. sayfalar[] içinde ayrı bir "Genel Bakış" satırı olarak TEKRARLANMAZ.
    anaSayfa: "/qr-menu",
    sayfalar: [
      { ad: "Kategoriler", yol: "/qr-menu/kategoriler", capability: "qr.kategori.yonet", ikon: "tag" },
      { ad: "Ürünler",     yol: "/qr-menu/urunler",     capability: "qr.urun.*", ikon: "shopping-bag" },
      { ad: "Masalar",     yol: "/qr-menu/masalar",     capability: "qr.masa.yonet", ikon: "layout-grid" },
      { ad: "Garson Çağrı", yol: "/qr-menu/garson-cagri", icOzellik: "qr.garson_cagri.*", ikon: "bell" },
    ],
  },
  misafirYuzey: {                 // genel desen — QR'a özel değil
    yolOneki: "/menu",            // qr.kodbox.com.tr/{slug}/menu/[masa]
    publicVeri: ["menu", "kategori", "urun"],
    yazmaEylemleri: ["garson_cagri.olustur"],  // entitlement'a bağlı
  },
  realtimeEventler: ["qr.garson_cagri.yeni", "qr.urun.degisti"],
}
```

---

## 4. Çapraz Kesen Sistemler

### 4.1 Auth & oturum
- **Access token bellekte** (Zustand, JS değişkeni) tutulur; **refresh token httpOnly cookie**. Sayfa yenilemede `/auth/refresh` ile access yeniden alınır.
- **API client**: 401 → otomatik bir kez refresh dener → başarısızsa oturum temizlenir, `/giris`'e yönlenir.
- **middleware.ts**: (1) Host'u oku → panel mi misafir mi. (2) Panel ise refresh cookie yoksa `/giris`. (3) Role göre soft-redirect: `tenant_*` → `/admin` denerse `/`, `platform_admin` → tenant route'a denerse `/admin`.
- **Layout route guard**: server component layout, rol/entitlement uyuşmazlığında redirect/404.
- Soft-redirect ve token-expiry kuralları: prd.md "Yönlendirme Kuralları" tablosu.

### 4.2 Ability (yetki) sistemi
- Efektif yetki (**Entitlement ∩ Grant**) **sunucuda** hesaplanır; oturum açılışında + kritik değişimde `/me/abilities` ile çekilir, Zustand'da snapshot tutulur, TanStack Query ile tazelenir.
- `useAbility()` → `can("qr.urun.olustur")` döner.
- **3 katman gizleme:** menü öğesi (manifest capability), sayfa-içi buton/aksiyon (`can()` ile render edilir/edilmez), route guard. **API son sözdür** — frontend yalnız gizler, güvenlik sunucuda.
- Yetkisiz öğe **DOM'a hiç basılmaz** (`display:none` değil).

### 4.3 Host→tenant çözümleme
- `lib/host`: `my.` → panel; `{slug}.kodbox.com.tr` veya özel domain → misafir + firma çözümü (sunucudan firma brand+yayın verisi).
- Misafir kabuk mount'ta firma `--brand-*` token'larını `<html>` style'ına enjekte eder (BrandThemeProvider).

### 4.4 Tema
- **Core panel:** light/dark; Zustand + `data-theme` attribute + CSS var (DESIGN.md §2). Topbar'da toggle. Sistem tercihi varsayılan.
- **Misafir:** light varsayılan; dark firma brand token'ından türetilir (DESIGN.md §1.1). Firma yalnız izinli token override eder.

### 4.5 Realtime
- **SocketProvider** kök layout'ta; handshake'te JWT (prd.md). Bağlantı kurulunca **firma odasına token'daki tenant_id ile** katılır (istemci firma kimliği bildirmez).
- `useRealtime(event, handler)`: sayfa mount'ta abone, unmount'ta çöz. Handler genelde ilgili **TanStack Query cache'ini günceller** (invalidate veya setQueryData).
- Oturum/cihaz iptalinde sunucu pub-sub ile soketi düşürür → client "oturum kapatıldı" toast'u + `/giris`.

### 4.6 Veri çekme deseni
- **queryKeys** merkezi: `["firma", id]`, `["urunler", { kategori }]` vb.
- Liste → tablo/grid; detay → ayrı query. **Optimistic update** yazma aksiyonlarında; hata olursa rollback + toast.
- Realtime olayı geldiğinde cache senk (örn. yeni garson çağrısı → `["garson-cagri"]` listesine ekle).
- Hata: retry (idempotent GET), kullanıcıya hata kartı/toast.

### 4.7 Form deseni
- RHF + zod resolver; alan hataları input altında (DESIGN.md §8.7). Submit sırasında buton disabled + spinner. Sunucu doğrulama hatası ilgili alana eşlenir (`setError`). Zorunlu alan `*`.

### 4.8 Bildirim (toast)
- sonner; success/warn/danger/info (DESIGN.md §8.9). API 403 → "Bu işlem için yetkiniz yok" danger toast. Yıkıcı/hata toast'ları kalıcı (manuel kapat).

### 4.9 Yükleme / boş / hata durumları
- **Loading:** skeleton satır/kart (tablo ve grid için). Buton submit → inline spinner.
- **Empty:** DESIGN.md §8.10 empty-state (ikon + başlık + açıklama + CTA). Gerçek veri yoksa "—".
- **Error:** sayfa içi hata kartı + "Tekrar dene"; kritik değilse toast.

### 4.10 PWA & sürüm/cache (prd.md v1.5)
- `manifest.webmanifest` (installable, ikon, tema rengi), iOS "ana ekrana ekle".
- Service worker: yeni SW → `skipWaiting` + `clients.claim`; **sessiz oto-yenileme**, reload **bir sonraki route geçişinde / kayıtsız form yokken** (veri kaybı koruması).
- Build ID gömülü; runtime/SW karşılaştırır, uyuşmazlıkta günceller. Static asset'ler içerik-hash'li (otomatik invalidation).
- Misafir yüzeyde SW agresif değil (her zaman güncel menü); panelde uygulama kabuğu cache + veri ağdan.

### 4.11 Bildirim (in-app + push)
- **NotificationProvider** kök layout'ta, `SocketProvider`'ın içinde/yanında mount edilir; oturum açılışında `GET /bildirimler/okunmamis-sayisi` ile başlangıç sayacını çeker, ardından `useRealtime('notification.yeni', …)` ile canlı günceller; `useRealtime('notification.okundu', …)` ile çok-cihaz senkronizasyonu yapar (başka sekmede/cihazda okunan bildirim burada da düşer).
- **Ses (kritik düzeltme):** `AudioContext` tarayıcıda **askıya alınmış (suspended)** başlar ve yalnız bir kullanıcı jestinden (tıklama/tuş) sonra `resume()` ile açılır — mevcut garson-çağrı sayfasındaki "ses bazen çalmıyor" bug'inin kökü budur (her bildirimde yeni bir `AudioContext` açıp kapatmak, unlock durumunu hiç kalıcı kılmaz). Düzeltme: `NotificationProvider` **tek** bir `AudioContext`'i uygulama ömrü boyunca tutar; ilk kullanıcı etkileşiminde (`click`/`keydown`, bir kerelik listener) `ctx.resume()` çağrılır; sonraki tüm bildirim sesleri aynı (artık unlock edilmiş) context üzerinden çalınır. Ses, garson çağrısına özel değildir — gelen **her** `notification.yeni` olayında (onem'e göre farklılaştırılabilir) çalar.
- **NotificationBell** (Topbar, §5.2/5.3 wireframe'deki 🔔 rozeti budur): okunmamış sayaç badge'i + tıklanınca son-N bildirim listesi (dropdown, `GET /bildirimler?limit=N`); bir öğeye tıklamak `PATCH /bildirimler/:id/okundu` çağırır + ilgili deep-link'e (`veri.url` veya `veri` alanından türetilen route) yönlendirir; dropdown altında "Tümünü gör" → `/bildirimler`.
- **`/bildirimler` sayfası** (standart modül iskeleti — §4.9/§4.10 desenleriyle aynı): PageHeader "Bildirimler" + [Tümünü okundu işaretle] aksiyonu + filtre (tür/önem/okunma durumu) + liste (sayfalama) + loading/empty/error durumları + realtime senk (`notification.yeni` yeni öğeyi listeye ekler). Bkz. §6.C.7.
- **Garson çağrı sesi artık sayfa-bağımsız:** `/qr-menu/garson-cagri` sayfası kendi `bildirimSesi()` fonksiyonunu ve ona bağlı ses çalma sorumluluğunu kaldırır; ses artık `NotificationProvider` üzerinden, uygulama hangi sayfada olursa olsun çalar. Sayfanın kendi `useRealtime('qr.garson_cagri.yeni', …)` aboneliği **listeyi optimistik güncellemek için** bir süre daha korunur (deprecate-then-delete — bkz. PRD Faz B); toast/ses artık merkezi akıştan gelir, sayfadan değil. Bkz. §6.D.5.
- **Web Push abonelik UI:** `/hesap/guvenlik` (§6.F.2) içinde ayrı bir "Bildirimler" bölümü olarak "Bildirimleri aç" akışı (per-kullanıcı/per-cihaz; hesap kapsamında) → `Notification.requestPermission` → `PushManager.subscribe` → `POST /push/abone` (`{ endpoint, keys: { p256dh, auth } }`); kapatmak isteyen kullanıcı `POST /push/abonelik-iptal` (`{ endpoint }`). `NEXT_PUBLIC_VAPID_PUBLIC_KEY` env'i `PushManager.subscribe` için kullanılır (bkz. §2.2 config yüzeyi eki).

---

## 5. Layout Kabukları

### 5.1 Auth kabuğu (`(auth)`)
Sidebar/topbar yok. Ortalı kart, üstte Kodbox logosu, altında ince footer.

```
┌───────────────────────────────────────────────┐
│                                                 │
│                  [ Kodbox logo ]                │
│           ┌───────────────────────────┐         │
│           │   Başlık (H1, Geist 24)   │         │
│           │   açıklama (muted 14)     │         │
│           │                           │         │
│           │   [ form alanları ]       │         │
│           │   [ Primary buton ]       │         │
│           │   yardımcı link (ghost)   │         │
│           └───────────────────────────┘         │
│              © Kodbox · gizlilik                 │
└───────────────────────────────────────────────┘
```

### 5.2 Admin kabuğu (`(admin)/admin`) ve 5.3 Panel kabuğu (`(panel)`)
Aynı görsel dil (DESIGN.md §8.1/§8.2); yalnız sidebar içeriği role göre değişir. Kabuk kendisi
`p-3`/`p-6` boşlukla dolgulanır — Sidebar (koyu rail) ve içerik kolonu bu boşluk içinde **yüzen
kartlar** gibi durur (bitişik/sıfır-boşluklu panel değil). Sidebar 264px ↔ 80px (daraltılabilir),
üst topbar 56px sticky.

```
 ┌────────┐ ┌──────────────────────────────────────────┐
 │▓▓▓▓▓▓▓▓│ │  Breadcrumb / sayfa                ☾ 🔔  │  ← Topbar 56px
 │  K KB  │ │  ────────────────────────────  [Avatar▿]  │
 │▓▓▓▓▓▓▓▓│ │                                            │
 │◎ Genel │ │   ┌── PageHeader: H1 + [Aksiyon butonu] ─┐ │
 │🏢 Firma▾│ │   │                                       │ │
 │🧩 Modül │ │   │   İçerik bölgesi (tablo / kart /     │ │
 │📋 Audit │ │   │   form / boş durum)                   │ │
 │🗑 Çöp   │ │   │                                       │ │
 │────────│ │   └───────────────────────────────────────┘ │
 │⚙ Ayarlar▾│ │                                            │
 │        │ │                                            │
 │«Daralt │ │                                            │
 │⏻ Çıkış │ │                                            │
 └────────┘ └──────────────────────────────────────────┘
  Rail (koyu, yüzen)     İçerik (akışkan)
```

- **Rail (Sidebar):** koyu zemin (`--rail-bg`, temadan bağımsız), aktif öğe = ikon-tile
  `--rail-active`/`--rail-ico` (sol şerit indikatörü YOK — bkz. DESIGN.md §8.1/§2.3). `▾` işaretli
  öğeler (Firmalar, Ayarlar) akordeon — >1 alt sayfası olan bölüm/modül. Footer'da "Daralt/Genişlet"
  + "Çıkış".
- Topbar sağ: tema toggle, **NotificationBell** (badge nokta + okunmamış sayaç, dropdown liste —
  bkz. §4.11), avatar + rol etiketi.
- **Mobil (`<lg`):** Sidebar tamamen gizlenir; yerine altta yüzen koyu hap **BottomNav** gelir
  (kayan aktif gösterge, taşan öğeler yatay kaydırılır — DESIGN.md §8.1). Topbar'da hamburger
  **yok** (açılacak drawer kalmadı).

### 5.4 Hesap kabuğu (`(hesap)/hesap`)
Panel kabuğu içinde; içerik alanında sol dar sekme listesi (Profil / Güvenlik / Oturumlar) + sağda içerik.

```
┌─ Hesabım ───────────────────────────────────┐
│ ┌─────────┐  ┌──────────────────────────────┐│
│ │ Profil ◀│  │  Seçili sekme içeriği         ││
│ │ Güvenlik│  │  (form / liste)               ││
│ │ Oturumlar│ │                               ││
│ └─────────┘  └──────────────────────────────┘│
└─────────────────────────────────────────────┘
```

### 5.5 Misafir kabuğu (`(public)`) — Katman 2 Tenant-Branded
Auth yok. Üstte sticky firma başlığı (logo + ad, `--brand-*`), altta içerik, en altta funnel.

```
┌───────────────────────────────────────┐
│ [firma logo]  Köşe Kafe        (Masa 5)│ ← sticky, brand renkli
│ [Kategoriler: Kahveler · Tatlılar …]   │ ← sticky sekme (brand-primary-soft)
├───────────────────────────────────────┤
│  ▸ Kahveler                            │
│  ┌─────────┐ ┌─────────┐               │
│  │ [görsel]│ │ [görsel]│   ürün kartı  │
│  │ Latte   │ │ Espresso│               │
│  │ ₺45     │ │ ₺35     │   (mono fiyat)│
│  └─────────┘ └─────────┘               │
│  ▸ Tatlılar …                          │
│                                        │
│  [ 🔔 Garson Çağır ]  ← brand-primary  │ (entitlement açıksa)
├───────────────────────────────────────┤
│   Bu menü Kodbox ile hazırlandı →      │ ← funnel, nötr
└───────────────────────────────────────┘
```

---

## 6. Sayfa Sayfa Spec

### 6.A — Auth Sayfaları

#### 6.A.1 Giriş — `/giris`
- **Amaç:** E-posta + şifre ile giriş. **Kayıt ol yok** (yönetilen B2B).
- **Erişim:** Herkese açık. Girişliyse role göre `/` veya `/admin`'e redirect.
- **Bölgeler:** logo → başlık "Giriş yap" → form → "Şifremi unuttum" linki.
- **Form (RHF+zod):** E-posta (email), Şifre (password, göster/gizle), "Beni hatırla" (opsiyonel), [Giriş yap] primary.
- **Aksiyonlar:** Submit → `/auth/login`. Başarı → role göre yönlenme. Hata → genel "E-posta veya şifre hatalı" (kullanıcı enumeration yok).
- **Durumlar:** submitting → buton spinner; rate-limit/kilit → "Çok fazla deneme, sonra tekrar deneyin" (prd.md brute-force).
- **Realtime:** yok.

```
[ Kodbox ]
Giriş yap
E-posta  [____________________]
Şifre    [____________________] 👁
[x] Beni hatırla        Şifremi unuttum?
[        Giriş yap        ]
```

#### 6.A.2 Şifremi Unuttum — `/sifremi-unuttum`
- **Amaç:** E-posta ile sıfırlama linki iste.
- **Erişim:** Herkese açık.
- **Form:** E-posta → [Sıfırlama linki gönder].
- **Aksiyonlar:** Submit → `/auth/forgot`. **Her zaman aynı başarı mesajı** ("Eğer bu e-posta kayıtlıysa link gönderildi") — enumeration koruması (prd.md). Rate-limit.
- **Durumlar:** gönderildi onay ekranı; geri dön linki.

#### 6.A.3 Şifre Sıfırla — `/sifre-sifirla/[token]`
- **Amaç:** Token ile yeni şifre belirle.
- **Erişim:** Geçerli token (tek kullanım, ~1 saat). Geçersiz/süreli dolmuş → hata kartı + "Yeni link iste".
- **Form:** Yeni şifre + tekrar (zod: min uzunluk/güç), [Şifreyi güncelle].
- **Aksiyonlar:** Submit → `/auth/reset`. Başarı → `/giris` + success toast.

#### 6.A.4 Kurulum (Davet) — `/kurulum/[token]`
- **Amaç:** Davet linkiyle ilk şifre belirleme (super_admin/firma_admin oluşturmuş, link elle iletilmiş).
- **Erişim:** Geçerli davet token (tek kullanım, ~72 saat). Geçersiz → "Link geçersiz/süresi dolmuş, yöneticinizden yeni link isteyin".
- **Bölgeler:** Karşılama ("X firmasına hoş geldiniz, hesabınızı kurun") + e-posta (salt-okunur, dolu) + şifre + tekrar.
- **Aksiyonlar:** Submit → hesap aktive, otomatik giriş → role göre yönlenme.

---

### 6.B — Platform Paneli (`my.kodbox.com.tr/admin`, platform_admin)

#### 6.B.1 Genel Bakış — `/admin`
- **Amaç:** Sistem nabzı.
- **Bölgeler:** Stat kartları (Toplam firma · Aktif kullanıcı · Bugünkü olay/uyarı · Bekleyen çöp kutusu) → son audit olayları (mini tablo) → sistem uyarıları paneli (varsa) → hızlı aksiyon ("Yeni firma").
- **Bileşenler:** StatCard (DESIGN.md §8.4), DataTable (kısa), uyarı kartı.
- **Realtime:** Sistem uyarıları canlı düşer (operasyonel uyarı kanalı — panel).

```
Genel Bakış                                  [+ Yeni firma]
┌─Firma──┐ ┌─Kullanıcı┐ ┌─Olay/uyarı┐ ┌─Çöp kutusu┐
│  42    │ │   118    │ │    3 ⚠     │ │   2       │
└────────┘ └──────────┘ └───────────┘ └───────────┘
Son olaylar                         Sistem uyarıları
[ tablo: kim · ne · ne zaman ]      [ ⚠ webhook teslim hatası ]
```

#### 6.B.2 Firmalar (liste) — `/admin/firmalar`
- **Amaç:** Tüm firmaları yönet.
- **Bölgeler:** PageHeader "Firmalar" + [+ Yeni firma]; arama/filtre (durum); DataTable.
- **Tablo kolonları:** Logo+Ad · Slug · Durum (badge: Aktif/Donduruldu) · Kullanıcı (n/limit) · Modül sayısı · Oluşturma · [⋯ menü].
- **Satır aksiyonları (⋯):** Detay · Modüller · Kullanıcılar · Ayarlar · **Firmayı sil** (destructive → ad-yazma + 2FA akışı).
- **Durumlar:** boş → empty-state "Henüz firma yok" + CTA.

```
Firmalar                                     [+ Yeni firma]
🔍 ara…                              Durum ▿
┌────────────────────────────────────────────────────┐
│ Logo Ad        Slug       Durum   Kull.  Modül   ⋯ │
│ ▣  Köşe Kafe   kosekafe   ●Aktif  3/5    2       ⋯ │
│ ▣  Banu Kafe   banukafe   ●Aktif  1/2    1       ⋯ │
└────────────────────────────────────────────────────┘
```

#### 6.B.3 Yeni Firma — `/admin/firmalar/yeni`
- **Amaç:** Firma oluştur (slug + logo + kullanıcı limiti).
- **Form (RHF+zod):**
  - Firma adı (zorunlu).
  - **Slug** (zorunlu, DNS-güvenli: küçük harf/rakam/tire, benzersiz, yasaklı listede değil). Yan bilgi: "Misafir adresi: `slug.kodbox.com.tr` — **sonra değişmez**". Canlı uygunluk kontrolü (debounce → API: `GET /api/v1/firmalar/slug-kontrol?slug=`).
  - **Logo** yükleme (R2; önizleme; maks boyut).
  - Kullanıcı limiti (sayı, öneri 2–5+).
- **Aksiyonlar:** [Oluştur] → firma detayına git; sonraki adım entitlement atama (akış 7.3).
- **Durumlar:** slug çakışması/yasaklı → alan hatası; submitting spinner.

```
Yeni Firma
Firma adı [__________________]
Slug      [kosekafe________]  → kosekafe.kodbox.com.tr  ✓ uygun
          ⚠ Slug sonradan değiştirilemez (QR kodları buna bağlı)
Logo      [ ▣ yükle ]  (önizleme)
Kullanıcı limiti [ 5 ]
                                   [İptal] [Oluştur]
```

#### 6.B.4 Firma Detay — `/admin/firmalar/[firmaId]`
- **Amaç:** Tek firma özeti + alt sekmelere kapı.
- **Bölgeler:** Başlık (logo+ad+durum badge) + sekme/sub-nav (Genel · Modüller · Kullanıcılar · Ayarlar) + özet kartlar (kullanıcı n/limit, aktif modüller, son olaylar).
- **Aksiyonlar:** Durum değiştir (Dondur), **Firmayı sil** (destructive akış).

#### 6.B.5 Firma — Modüller (Entitlement) — `/admin/firmalar/[firmaId]/moduller`
- **Amaç:** Firmaya **modül + iç-özellik** entitlement aç/kapat (prd.md iki katmanlı yetki katman 1).
- **Bölgeler:** Modül listesi (kayıtlı tüm modüller); her modül kartında: aç/kapa toggle + altında iç-özellik toggle'ları (örn. QR → "Garson çağırma").
- **Modül kaldırma 3 mod:** Bir modülü kapatırken seçim — **Tam Silme / Dondurma / Gizleme** (prd.md). Tam Silme → destructive akış (ad-yazma + 2FA).
- **Aksiyonlar:** Toggle → anında `/admin/.../entitlement` (optimistic + toast). Entitlement geri alınınca grant'lar inert olur (sunucu işi; UI sadece durumu yansıtır).
- **Durumlar:** dondurulmuş modül "salt-okunur" rozetiyle gösterilir.

```
Köşe Kafe › Modüller
┌─ QR Menü ──────────────────────────  [● Açık] ─┐
│   ├ Garson çağırma            [● Açık]          │
│   └ (diğer iç-özellikler…)    [○ Kapalı]        │
│   [Modülü kaldır ▿]  → Tam sil / Dondur / Gizle │
└────────────────────────────────────────────────┘
┌─ Duyurular ───────────────────────  [○ Kapalı] ─┐
└────────────────────────────────────────────────┘
```

#### 6.B.5.1 Firma — Modül Detayı — `/admin/firmalar/[firmaId]/moduller/[modulId]`
- **Amaç:** O firmanın o modülüyle ilgili ayar/limit + kullanım + işlem günlüğü + (varsa) dış API yönetimi tek yerde (MODULE-STANDARD §1.15 "Modül Ayar Şeması" + §1.16 "Modül İşlem Günlüğü & Raporları" + §1.19 "Modül Dış API'leri"). Entitlement/kaldırma akışından **bağımsız**; §6.B.5'teki toggle/dropdown burada değişmez.
- **Giriş:** §6.B.5 listesindeki modül başlığına tıklanınca açılır.
- **Bölgeler:** PageHeader (geri linki) + üç sabit sekme + opsiyonel 4. (`Tabs`):
  - **Ayarlar:** Form alanları backend'in döndürdüğü `semaAlanlari`'ndan (manifest `ayarSemasi`) **otomatik** üretilir: `tip="sayi"` → sayı input, `switch` → toggle, `metin` → metin input. Modülün ayarı yoksa EmptyState. Kaydet → `PUT .../ayarlar` (toast); sunucu semantik doğrulama yapar (tip/min-max/bilinmeyen key).
  - **Kullanım & Rapor:** Üstte domain KPI StatCard'ları (`GET .../kpi` — opsiyonel, sağlayıcı yoksa boş) → altında günlük/aylık/yıllık seçici (`Select`) + mini bar grafik (`MiniBarChart`, `GET .../rapor?aralik=`) + işlem türü kırılım tablosu + toplam. Rapor **jeneriktir** — her modülde kod yazmadan çalışır.
  - **İşlem Günlüğü:** `GET .../gunluk`'tan sayfalı DataTable (Zaman · Aktör · İşlem · Kaynak) + satır → detay Dialog (eski/yeni JSON, `/admin/audit-log` render deseniyle aynı). Jeneriktir.
  - **API'ler (opsiyonel — MODULE-STANDARD §1.19):** Modül manifestinde `firmaModulApiler` ilan ediyorsa görünür (`GET .../api` boş dönerse sekme hiç render edilmez). Her ilan edilen API için bir kart: durum rozeti (Aktif/İptal edildi/Üretilmedi) · [Üret]/[Yenile]/[İptal] · ham anahtar **bir kez** gösteren kopyala-kapat dialoğu · (`originDestekli` ise) origin allowlist editörü (ekle/sil + kaydet). Jenerik `ModulApiProvider` sözleşmesi üzerinden çalışır — modül başına özel sayfa yazılmaz.
- **Durumlar:** her sekme kendi loading skeleton / hata kartı + tekrar dene'sini bağımsız yönetir (standart iskelet).

#### 6.B.6 Firma — Kullanıcılar — `/admin/firmalar/[firmaId]/kullanicilar`
- **Amaç:** Firma kullanıcılarını gör + **ilk firma_admin oluştur**.
- **Bölgeler:** PageHeader + [+ Kullanıcı] (limit doluysa disabled + "Limit doldu"); DataTable (Ad · E-posta · Rol · Durum · Son giriş · ⋯).
- **Yeni kullanıcı:** modal/form (ad, e-posta, rol=firma_admin). Oluşturunca **davet linki üretilir → ekranda gösterilir + kopyala** (otomatik mail yok). Süresi dolarsa "Yeni link üret".
- **Satır aksiyonları:** Davet linkini yeniden üret · Pasifleştir/Sil (soft delete).

```
Köşe Kafe › Kullanıcılar (3/5)        [+ Kullanıcı]
[ tablo: Ad · E-posta · Rol · Durum · Son giriş · ⋯ ]
— modal: Kullanıcı oluşturuldu —
Davet linki: https://my.kodbox.com.tr/kurulum/abc123  [Kopyala]
⚠ Bu linki kullanıcıya siz iletin (72 saat geçerli)
```

#### 6.B.7 Firma — Ayarlar — `/admin/firmalar/[firmaId]/ayarlar`
- **Amaç:** Firma adı/logo/limit düzenle (slug **hariç** — immutable, salt-okunur gösterilir).
- **Aksiyonlar:** Kaydet (optimistic + toast); **Firmayı sil** (destructive akış, en altta "Tehlikeli bölge" kartı).

#### 6.B.8 Modüller (Registry) — `/admin/moduller`
- **Amaç:** Sisteme kayıtlı (self-registered) modülleri listele; satıra tıklayınca detay ekranına git.
- **Bölgeler:** Tablo: modül adı+id · durum (Aktif/Pasif) · misafir yüzeyi var mı · capability sayısı · realtime event sayısı. (Salt görüntüleme; modül kodla eklenir.)

#### 6.B.8.1 Modül Detayı — `/admin/moduller/[modulId]`
- **Amaç:** Tek bir modülün kimliğini + platform (sistem geneli) operasyonel özetini göster (MODULE-STANDARD.md "Modül Özeti" bölümü — `ModulOzetProvider` sözleşmesi).
- **Bölgeler:**
  - **Kimlik başlığı:** geri linki · ikon · ad · sürüm · `id` (mono) · durum badge (Aktif/Pasif) · Misafir Yüzeyi badge (varsa) · açıklama.
  - **İstatistikler:** `GET /moduller/:id/ozet` → `istatistikler[]` — StatCard grid ("şu ne kadar oldu"); `sinyal` alanı `iyi`/`uyari` trend rengine eşlenir (DESIGN §8.4).
  - **Son Hareketler:** aynı özetten `sonHareketler[]` — zaman · başlık · firma ("nerede ne oldu"); boşsa EmptyState.
  - **Teknik Bilgi (katlanır, `<details>`):** capability'ler · iç-özellikler · realtime eventler · tablolar/RLS notu · misafir yüzeyi · kapı (public interface) — eski açılır kartın taşınmış hali.
- **Durumlar:** detay yüklenemezse hata kartı + tekrar dene; özet sağlayıcısı yoksa "Bu modül henüz platform özeti sağlamıyor" EmptyState'i (sayfanın geri kalanı çalışmaya devam eder).
- **Yetki:** yalnız `platform_admin` (mevcut `/moduller` registry ile aynı).

#### 6.B.9 Audit Log — `/admin/audit-log`
- **Amaç:** Tüm sistemdeki değişmez (append-only) olay kaydı.
- **Bölgeler:** Güçlü filtre (firma · kullanıcı · aksiyon tipi · tarih aralığı · kayıt tipi); DataTable (Zaman · Aktör · Firma · Aksiyon · Kayıt · Eski→Yeni); satır → detay drawer (eski/yeni değer farkı). super_admin RLS bypass olayları da görünür.
- **Durumlar:** büyük veri → sayfalama/sonsuz kaydırma; export (opsiyonel).

#### 6.B.10 Çöp Kutusu — `/admin/cop-kutusu`
- **Amaç:** Yıkıcı silinen firma/modül verisi (30 gün) — geri yükle.
- **Bölgeler:** Tablo (Tür · Ad · Silen · Silinme tarihi · Kalan gün · [Geri yükle]). Kalan gün azaldıkça uyarı rengi.
- **Aksiyonlar:** Geri yükle → onay modalı → veri+yetki döner. Otomatik temizlik BullMQ (sunucu); UI sadece kalan süreyi gösterir.

#### 6.B.11 Ayarlar — Güvenlik (2FA) — `/admin/ayarlar/guvenlik`
- **Amaç:** super_admin 2FA (TOTP) enrollment + kurtarma kodları + şifre.
- **Bölgeler:**
  - **2FA kurulumu:** "Etkinleştir" → QR kod göster (authenticator okut) → doğrulama kodu gir → onayla → **kurtarma kodları** üretilir, indir/kopyala (bir kez gösterilir).
  - 2FA durumu (Aktif/Pasif), "Kurtarma kodlarını yenile", "2FA'yı kaldır" (onaylı).
  - Şifre değiştir formu.
- **Önem:** Yıkıcı işlemler 2FA gerektirir (akış 7.5); 2FA kurulu değilse yıkıcı işlemde "Önce 2FA kurun" yönlendirmesi.

```
Güvenlik › İki Adımlı Doğrulama
Durum: ● Aktif
[QR] Authenticator ile okutun → [______] doğrula
Kurtarma kodları: 8 adet  [Yenile] [İndir]
─ Şifre değiştir ─ [eski][yeni][yeni tekrar] [Güncelle]
```

#### 6.B.12 Ayarlar — Bağlantılar — `/admin/ayarlar/baglantilar`
- **Amaç:** Operasyonel uyarı kanalları (prd.md): Telegram + uyarı e-postası.
- **Bölgeler:** Telegram (bot token + chat id + [Test mesajı gönder] + aç/kapa); Uyarı e-postası (adres + aç/kapa); kanal başına durum/son test.
- **Not:** Telegram = operasyonel uyarı kanalı (2FA değil).

#### 6.B.13 Ayarlar — E-posta Şablonları — `/admin/ayarlar/e-posta-sablonlari[/[sablonId]]`
- **Liste:** Şablon anahtarı/adı (şifre sıfırlama, yeni-cihaz bildirimi…) · son güncelleme · [Düzenle].
- **Düzenle:** subject (input) + html gövde (kod/zengin editör) + kullanılabilir placeholder listesi (örn. `{{ad}}`, `{{link}}`) + **önizleme** (örnek veriyle render) + [Kaydet]. DB'de tutulur, deploy gerektirmez (prd.md).

```
E-posta Şablonu: Şifre Sıfırlama
Başlık [Şifrenizi sıfırlayın]
Gövde  [ <html> … {{link}} … </html> ]   Placeholder: {{ad}} {{link}}
[Önizleme]                                   [İptal] [Kaydet]
```

---

### 6.C — Firma Paneli (`my.kodbox.com.tr/`, tenant_admin + tenant_user)

#### 6.C.1 Genel Bakış — `/`
- **Amaç:** Firmanın günlük nabzı; yetkili olunan modüllere hızlı giriş.
- **Bölgeler:** Karşılama (firma logo+ad) → erişimli modül kartları (her biri özet + "Aç") → role göre ek: tenant_admin için kullanıcı/limit kartı.
- **Görünürlük:** Yalnız entitlement∩grant modüller. Yetkisizse kart yok.
- **Realtime:** Modül özetleri canlı (örn. bekleyen garson çağrısı sayısı).

#### 6.C.2 Kullanıcılar (liste) — `/kullanicilar`  *(yalnız tenant_admin)*
- **Amaç:** Çalışanları yönet (limit dahilinde oluştur + grant).
- **Bölgeler:** PageHeader + [+ Çalışan] (limit doluysa disabled); DataTable (Ad · E-posta · Durum · Son giriş · ⋯).
- **Yeni çalışan:** form (ad, e-posta) → davet linki üretilir + gösterilir (elle iletilir).
- **Satır:** Detay (grant), Davet linki yenile, Pasifleştir/Sil (soft delete; limitten düşer).

#### 6.C.3 Kullanıcı Detay (Grant atama) — `/kullanicilar/[kullaniciId]`  *(tenant_admin)*
- **Amaç:** Çalışana **yalnız firmanın entitlement'ı dahilinde** capability grant ver/al (prd.md: grant ⊆ entitlement).
- **Bölgeler:** Kullanıcı bilgisi + modül modül capability listesi (checkbox/toggle). **Firmanın entitlement'ı olmayan capability gri/gizli** (verilemez). Değişiklik anında kaydedilir (optimistic + toast).
- **Durumlar:** entitlement sonradan kalkarsa ilgili grant "etkisiz" rozetiyle görünür (inert).

```
Ahmet › Yetkiler
QR Menü
  [x] Ürün oluştur   [x] Ürün düzenle   [ ] Ürün sil
  [x] Kategori yönet [ ] Garson çağrı yönet
Duyurular   (firmada entitlement yok — gri, verilemez)
```

#### 6.C.4 Ayarlar — Profil — `/ayarlar/profil`  *(tenant_admin)*
- **Amaç:** Firma logosu + adı (panel/branding için). Slug salt-okunur.
- **Form:** logo yükle (R2, önizleme) + ad → Kaydet.

#### 6.C.5 Ayarlar — Güvenlik — `/ayarlar/guvenlik`
- Şifre değiştir (+ ileride 2FA, super_admin açarsa). Hesap kabuğundaki güvenlikle örtüşür; firma_admin bağlamında.

#### 6.C.6 Oturumlar — `/oturumlar`
- **Amaç:** Aktif cihaz/oturum listesi + uzaktan kapatma (prd.md Seçenek A).
- **Bölgeler:** Tablo/kart (Cihaz/tarayıcı · Konum/IP · Son aktivite · "Bu cihaz" rozeti · [Kapat]).
- **Aksiyon:** Kapat → refresh token iptal; ilgili soket pub-sub ile düşer; "diğerlerini kapat" toplu aksiyon.

#### 6.C.7 Bildirimler — `/bildirimler`
- **Amaç:** Kullanıcının tüm in-app bildirimlerinin standart iskeletli tam listesi (Bildirim Çekirdek Servisi — CORE, bkz. §4.11).
- **Erişim:** Girişli her kullanıcı (tenant_admin, tenant_user); ek capability gerekmez — yalnız kendi `notification_receipt` kayıtları (`GET /bildirimler`).
- **Bölgeler:** PageHeader "Bildirimler" + [Tümünü okundu işaretle] aksiyonu; filtre çubuğu (tür/önem/okunma durumu); liste (sayfalama, §5.3 standart).
- **Bileşenler:** DataTable/liste satırı (ikon+önem rengi · başlık · kısa gövde · zaman · okunma durumu), EmptyState, Skeleton.
- **Aksiyonlar:** Satıra tıkla → `PATCH /bildirimler/:id/okundu` + ilgili deep-link'e git; [Tümünü okundu işaretle] → `POST /bildirimler/tumunu-okundu` (optimistic + toast).
- **Durumlar:** loading → skeleton satır; empty → "Henüz bildiriminiz yok"; error → hata kartı + "Tekrar dene".
- **Realtime:** `notification.yeni` → yeni öğe listenin başına eklenir (mount'taysa); `notification.okundu` → ilgili satırın okunma durumu senkronize edilir (çok-cihaz).

```
Bildirimler                          [Tümünü okundu işaretle]
Tür ▿   Önem ▿   Durum ▿
┌────────────────────────────────────────────────────┐
│ 🔔 Garson çağrısı — Masa 5      az önce      ● yeni │
│ ℹ Yeni cihaz girişi             2 sa önce    ✓ okundu│
└────────────────────────────────────────────────────┘
```

---

### 6.D — Modül: QR Dijital Menü (`/qr-menu/*`)

> Sidebar açılır grubu; her sayfa standart modül iskeleti (§4 + DESIGN.md). Aksiyon butonları grant'a göre render edilir.

#### 6.D.1 QR Menü — Ana Sayfa (hub) — `/qr-menu`
> **Bu sayfa QR'a özel değildir — GENEL KURALDIR.** Sidebar'da grup olan **her** modülün
> panel route kökü bir ana sayfadır (MODULE-STANDARD §1.18): navigasyon iki yönlü olsun
> diye (sidebar **ve** hub). Sidebar'da grup başlığına tıklamak hem grubu açar hem buraya
> gelir. Sayfa **jeneriktir**: modül başına iskelet yazılmaz, paylaşılan
> `ModulNabizSayfasi` bileşeni `modulId` ile render edilir.

- **Amaç:** Modül nabzı + alt sayfalara kapı.
- **Veri:** `GET /firma/moduller/qr/nabiz` — **tek istek** (jenerik `ModulNabizProvider`;
  RLS'li, tenant kendi verisini okur). Alt sayfaların liste uçları hub için çağrılmaz.
- **Bölgeler:** Stat kartları (Kategori · Ürün · Aktif masa · Bugün garson çağrısı) +
  kısayol kartları (manifest `sidebar.sayfalar`'dan türetilir; yetkisiz kısayol DOM'da yok).
- **Realtime:** manifest'in `realtimeEventler` listesindeki **herhangi** bir olay gelince
  nabız yeniden çekilir (garson çağrısı sayacı böylece canlı kalır) — modüle özel olay adı
  hub'da hardcode edilmez.
- **Nabız sağlamayan modül:** EmptyState + kısayollar; hata değil.

#### 6.D.2 Kategoriler — `/qr-menu/kategoriler`
- **Erişim:** `qr.kategori.yonet`.
- **Bölgeler:** PageHeader + [+ Kategori] (grant yoksa yok); sıralanabilir liste (drag-sıra opsiyonel); satır (ad · ürün sayısı · görünür mü · ⋯).
- **Aksiyonlar:** ekle/düzenle (modal: ad, sıra, görünürlük) / sil (onay). Optimistic + realtime senk.
- **Boş:** empty-state "İlk kategoriyi ekleyin".

#### 6.D.3 Ürünler — `/qr-menu/urunler`
- **Erişim:** `qr.urun.*` (olustur/duzenle/sil ayrı butonlar).
- **Bölgeler:** PageHeader + [+ Ürün]; filtre (kategori, görünürlük) + arama; kart grid veya tablo (görsel · ad · kategori · fiyat(mono) · durum · ⋯).
- **Ürün formu (modal/drawer):** ad, açıklama, fiyat, kategori, **görsel yükle (R2 public — misafire açık)**, görünürlük/"tükendi". zod doğrulama.
- **Aksiyonlar:** her buton ilgili grant'a bağlı (sil yok ise sil butonu render edilmez). Realtime: değişiklik diğer çalışanlara anında yansır.

```
QR Menü › Ürünler                         [+ Ürün]
Kategori ▿  Durum ▿   🔍
┌─────────┐ ┌─────────┐ ┌─────────┐
│ [görsel]│ │ [görsel]│ │ [görsel]│
│ Latte ₺45│ │Espresso │ │Cheesecake│
│ ●Görünür│ │ ●Görünür│ │ ○Tükendi │
│ ✎  🗑    │ │ ✎  🗑    │ │ ✎  🗑    │  (grant'a göre)
└─────────┘ └─────────┘ └─────────┘
```

#### 6.D.4 Masalar (QR üretme) — `/qr-menu/masalar`
- **Erişim:** `qr.masa.yonet`.
- **Bölgeler:** PageHeader + [+ Masa]; masa listesi (ad/no · QR önizleme · misafir URL · [QR indir/yazdır] · ⋯).
- **Aksiyonlar:** masa ekle (ad/no) → QR üretilir (`qr.kodbox.com.tr/{slug}/menu/[masaKodu]`); QR PNG indir / toplu yazdır. Masa sil (onay). masaKodu stabil (immutable, QR kırılmasın). masaKodu verilmezse backend `ad`'dan benzersiz üretir.

```
QR Menü › Masalar                         [+ Masa]
┌──────────────────────────────────────────────┐
│ Masa 5   [▣ QR]  menu/masa-5   [İndir][Yazdır]│
│ Masa 6   [▣ QR]  menu/masa-6   [İndir][Yazdır]│
└──────────────────────────────────────────────┘
```

#### 6.D.5 Garson Çağrı (canlı) — `/qr-menu/garson-cagri`
- **Erişim:** İç-özellik entitlement `qr.garson_cagri.*` (firmada açık olmalı) + grant. Kapalıysa **sidebar'da bile yok**.
- **Amaç:** Misafirden gelen çağrıları canlı gör + "ilgilenildi" işaretle.
- **Bölgeler:** Canlı çağrı listesi (Masa · zaman · durum: yeni/ilgilenildi). Yeni çağrı **realtime** üste düşer + badge.
- **Ses artık uygulama-geneli (bkz. §4.11):** Çağrı sesi bu sayfaya özel değildir; `NotificationProvider` üzerinden, kullanıcı uygulamanın hangi sayfasında olursa olsun çalar (garson çağrısı Bildirim Çekirdek Servisi'ne bağlandı — `notification.yeni`, `tur: "qr.garson_cagri.yeni"`). Bu sayfanın kendi `useRealtime('qr.garson_cagri.yeni', …)` aboneliği yalnız **listeyi optimistik güncellemek için** bir süre daha korunur (deprecate-then-delete).
- **Aksiyonlar:** "İlgilenildi" → çağrıyı kapat (realtime tüm çalışanlarda güncellenir).
- **Boş:** "Aktif çağrı yok".
- **Ses ayarları (⚙, hesap bazlı — SCHEMA.md §4.6 Model B):** PageHeader'da dişli ikonu bir Dialog açar; `GET/PATCH /qr/garson-cagri/ses-ayarlari` ile okunur/yazılır. **Hesap bazlıdır — cihaz/localStorage DEĞİL**, kullanıcı hangi cihaza girerse girsin tercihi onunla gelir.
  - **Sesli masa anonsu** (Switch): tarayıcının `speechSynthesis` (Web Speech API) ile çan sesinden sonra "Masa X garson çağırıyor" der — cihazda üretilir, sunucuya istek gitmez. Firma (`qr.ayarlar.yonet`, §6.D.6) bu özelliği kapattıysa Switch **kilitli** ("Firma tarafından kapatıldı") — kullanıcı açamaz. Cihazda Türkçe ses yoksa uyarı rozeti. "Anonsu dene" butonu ile test edilebilir.
  - **Bildirim sesi** (Switch): açık/kapalı; firma kapattıysa kilitli.
  - **Bildirim sesi türü** (Select): `bildirim`/`yumusak`/`dikkat` + "Firma varsayılanı (X)" seçeneği (kilit değil, yalnız miras) + ▶ dinle.

```
QR Menü › Garson Çağrı   ● canlı
┌──────────────────────────────────────┐
│ 🔔 Masa 5   az önce      [İlgilenildi]│  ← realtime düştü
│    Masa 2   3 dk önce     ✓ ilgilenildi│
└──────────────────────────────────────┘
```

#### 6.D.6 Ayarlar — `/qr-menu/ayarlar`
- **Erişim:** `qr.ayarlar.yonet`.
- **Kart 1 — Açılış Animasyonu:** misafir menüyü açtığında oynayan karşılama animasyonu aç/kapat + tür seçimi (`ACILIS_ANIMASYON_KATALOGU`, canlı Lottie önizleme).
- **Kart 2 — Garson Çağrı Sesi (firma) — SCHEMA.md §4.6 Model B, 1. katman:**
  - **Sesli anonsa izin ver** (Switch): kapalıysa **hiçbir kullanıcı** kendi hesabından (§6.D.5) sesli masa anonsunu açamaz — ana anahtar/kilit.
  - **Bildirim sesine izin ver** (Switch): kapalıysa garson çağrısında hiçbir kullanıcıda çan sesi çalmaz.
  - **Varsayılan bildirim sesi** (Select): `bildirim`/`yumusak`/`dikkat` + ▶ dinle. Kilit değil — kullanıcı kendi hesabından farklısını seçebilir.
  - Tek "Kaydet" butonu her iki kartı da `PATCH /qr/ayarlar` ile birlikte gönderir.

---

### 6.E — Modül: Duyurular (`/duyurular`)

#### 6.E.1 Duyurular (liste) — `/duyurular`
- **Erişim:** `duyuru.*` + grant. Sidebar'da **tek sayfa** olduğu için düz link (açılır grup değil).
- **Hub'dan muaf (MODULE-STANDARD §1.18):** Alt sayfası olmayan tek sayfalık modül kendi hub'ıdır — `/duyurular` ayrı bir özet ekranı değil, doğrudan liste sayfasıdır. Hub kuralı yalnız **grup** modüllerini bağlar.
- **Bölgeler:** PageHeader + [+ Duyuru] (grant'a göre); liste (başlık · durum aktif/taslak · oluşturan · tarih · ⋯).
- **Aksiyonlar:** oluştur/düzenle (`duyuru.duyuru.olustur/duzenle`), sil (`...sil`). Realtime: yeni duyuru aynı firma odasına yayılır.

#### 6.E.2 Duyuru Detay/Düzenle — `/duyurular/[duyuruId]`
- **Form:** başlık, içerik (zengin metin), yayın durumu (aktif/taslak) → Kaydet.
- **Cross-module kapı notu:** Bu modül `aktifDuyurulariGetir(firmaId)` kapısını ilan eder; QR misafir menüsü bu kapıyı çağırıp firma duyurusunu gösterebilir (prd.md) — frontend tarafında misafir menü başında opsiyonel duyuru şeridi.

---

### 6.F — Hesap (`/hesap/*`, tüm girişli kullanıcılar)

- **6.F.1 Profil** `/hesap/profil`: ad, profil resmi (R2), e-posta (salt-okunur) → Kaydet.
- **6.F.2 Güvenlik** `/hesap/guvenlik`: şifre değiştir (+ ileride 2FA); **"Bildirimler" bölümü** — Web Push "Bildirimleri aç/kapat" aboneliği (per-cihaz; bkz. §4.11).
- **6.F.3 Oturumlar** `/hesap/oturumlar`: 6.C.6 ile aynı; her kullanıcı kendi oturumlarını yönetir.

---

### 6.G — Misafir Yüzey (`qr.kodbox.com.tr/{firmaSlug}/menu/[masaKodu]`)

#### 6.G.1 QR Dijital Menü (misafir)
- **Amaç:** Anonim misafir menüyü görür; firma açtıysa garson çağırır.
- **Erişim:** Auth yok. Firma host'tan, masa path'ten. Salt-okunur public endpoint (yalnız yayınlanmış menü). Rate-limit.
- **Tasarım:** **Katman 2 Tenant-Branded** (DESIGN.md §9) — firma logo/renk/font; yapı sabit.
- **Bölgeler:** sticky firma başlığı (logo+ad+masa) → sticky kategori sekmeleri → kategori bazlı ürün kartları (görsel, ad, açıklama, fiyat mono) → (opsiyonel) firma duyuru şeridi (cross-module kapı) → **Garson Çağır** butonu (entitlement açıksa) → alt funnel "Kodbox ile hazırlandı".
- **Garson çağır:** `--brand-primary` buton → public write endpoint POST → başarı animasyonu + masa başına **cooldown** (tekrar spam engeli) → firmanın çalışan ekranlarına realtime düşer.
- **Durumlar:** menü boş → "Menü hazırlanıyor"; entitlement kapalı → garson butonu hiç yok; yükleme → skeleton kartlar; hatalı masa/firma → nazik 404 (brand'siz nötr).

```
[logo] Köşe Kafe                         Masa 5
[ Kahveler | Tatlılar | İçecekler ]   ← sticky
▸ Kahveler
 ┌──────────┐ ┌──────────┐
 │ [görsel] │ │ [görsel] │
 │ Latte    │ │ Espresso │
 │ kısa açk.│ │ kısa açk.│
 │ ₺45      │ │ ₺35      │
 └──────────┘ └──────────┘
        [ 🔔 Garson Çağır ]
   ── Bu menü Kodbox ile hazırlandı → ──
```

---

## 7. Kilit Akışlar (adım adım)

**7.1 Giriş → yönlenme:** `/giris` submit → token + role → `platform_admin`→`/admin`, `tenant_*`→`/`. Yanlış domain/role'de soft-redirect.

**7.2 Davet → kurulum:** Admin kullanıcı oluşturur → sistem davet linki üretir → admin ekranda görür+kopyalar → elle iletir → kullanıcı `/kurulum/[token]` → şifre belirler → otomatik giriş.

**7.3 Firma yaşam döngüsü:** `/admin/firmalar/yeni` (ad+slug+logo+limit) → detay → Modüller sekmesi: entitlement + iç-özellik aç → Kullanıcılar: firma_admin oluştur → davet linki göster. (prd.md KK#2 uçtan uca.)

**7.4 Kullanıcı + grant:** firma_admin `/kullanicilar` → çalışan oluştur (davet linki) → `/kullanicilar/[id]` → entitlement dahilinde grant ver. Entitlement dışı capability gri/verilemez.

**7.5 Yıkıcı silme (Mod 1 / firma silme):** Aksiyon → **onay modalı**: (1) modül/firma adını **elle yaz** (eşleşmezse buton disabled) + (2) **TOTP 2FA kodu** (6 hane). İkisi de geçerse sil → veri 30 gün çöp kutusuna. 2FA kurulu değilse → "Önce 2FA kurun" yönlendirmesi.

```
⚠ Köşe Kafe firmasını sil
Bu işlem geri alınamaz (30 gün çöp kutusu).
Onaylamak için firma adını yazın: [____________]
2FA kodu: [______]
                         [Vazgeç] [Sil] (destructive, ikisi geçerse aktif)
```

**7.6 Modül kaldırma 3 mod:** Entitlement ekranında "Modülü kaldır" → seçim:
- **Tam Silme** → destructive akış (7.5) → veri çöp kutusu.
- **Dondurma** → modül salt-okunur (firma geçmişi görür, yazma kilitli) — UI'da "Donduruldu" rozeti.
- **Gizleme** → firma modülü hiç görmez (sidebar'da yok), veri durur; tekrar açınca yetki+veri döner.

**7.7 Misafir garson çağır → çalışan:** Misafir butona basar → POST → çalışanın `/qr-menu/garson-cagri` ekranına (ve yalnız o firmaya) realtime düşer + bildirim. Çalışan "İlgilenildi" → tüm çalışanlarda senk.

---

## 8. Bileşen Envanteri (DESIGN.md ↔ shadcn eşlemesi)

| Bileşen | shadcn temeli | DESIGN.md | Not |
|---|---|---|---|
| Buton (primary/secondary/ghost/destructive) | `button` | §8.6 | varyantlar token'dan |
| Input + hata | `input`, `form`, `label` | §8.7 | RHF+zod ile |
| Veri tablosu | `table` + TanStack Table | §8.3 | zebra yok, mono sayısal |
| Badge/durum | `badge` | §8.5 | soft zemin + nokta |
| Modal/Dialog | `dialog` | §8.8 | yıkıcıda destructive footer |
| Onay + 2FA dialog | `dialog` + `input-otp` | §8.8 + 7.5 | ad-yazma + TOTP |
| Toast | `sonner` | §8.9 | sağ-alt yığın |
| Stat kartı | özel (core) | §8.4 | mono değer, trend |
| Empty state | özel (core) | §8.10 | ikon+başlık+CTA |
| Sidebar | özel (core) | §8.1 | dinamik, manifest |
| Topbar | özel (core) | §8.2 | tema toggle, avatar |
| NotificationBell | özel (core) | §8.2 | Topbar; badge + dropdown liste (§4.11) |
| Dropdown/menü (⋯) | `dropdown-menu` | — | satır aksiyonları |
| Sekme | `tabs` | — | hesap, firma detay |
| Toggle/switch | `switch` | — | entitlement/grant |
| Drawer (satır detayı / form) | `sheet` | §7 radius-lg | mobil sidebar artık BottomNav — §5.2 |
| Skeleton | `skeleton` | §4.9 | yükleme |
| Tenant-brand sağlayıcı | özel (core) | §9, §10 | `--brand-*` enjekte |

---

## 9. Responsive & Erişilebilirlik

- **Kırılımlar:** mobil <640 · tablet 640–1024 · masaüstü >1024. Sayfa kenar boşluğu 24 (mobil) → 48 (geniş) (DESIGN.md §6).
- **Sidebar mobilde:** gizlenir; yerine altta yüzen koyu hap **BottomNav** gelir (drawer/hamburger
  YOK — bkz. §5.2/DESIGN.md §8.1). Masaüstünde daraltılmış 80px ikon-only opsiyonu (localStorage kalıcı).
- **Tablolar mobilde:** yatay kaydırma veya kart görünümüne dönüşüm (kritik kolonlar).
- **Misafir mobil-öncelik:** dokunma hedefleri ≥44px (DESIGN.md §10.2); tek elle kullanım.
- **WCAG AA:** DESIGN.md §10; focus ring 2px her interaktif öğede; renk-körü güvenli (renk + ikon + metin). Form hataları metin + ikon. i18n v1 tek dil (TR) ama metinler ayrılabilir tutulur.

---

## 10. Modül Frontend Checklist (yeni modül "bitti" sayılmadan önce)

Yeni bir modül frontend'i şu kalemleri geçmeden tamamlanmış sayılmaz (prd.md Modül Checklist'in frontend uzantısı):

- [ ] Manifest frontend kaydı: sidebar (tek link/açılır grup), sayfa route'ları, ikon, capability eşlemeleri.
- [ ] **Ana sayfa (hub) — grup modüllerde zorunlu (MODULE-STANDARD §1.18):** manifest'te `sidebar.anaSayfa` ilan edildi (`sayfalar[]` içinde tekrarlanmadı); route dosyası jenerik `ModulNabizSayfasi` ile kuruldu (modüle özel iskelet yazılmadı); backend'de `ModulNabizProvider` sağlandı. Tek sayfalık modül → muaf.
- [ ] Her sayfa **standart iskelet** (PageHeader + aksiyon çubuğu + veri alanı + durumlar).
- [ ] **Render-anı yetki:** her buton/aksiyon `useAbility().can()` ile; yetkisiz → DOM'a basılmaz. Menü öğeleri entitlement∩grant'a göre.
- [ ] **Realtime:** ilan edilen event tipleri; sayfa mount'ta abonelik, unmount'ta temizlik; cache senk.
- [ ] **Durumlar:** loading (skeleton), empty (empty-state), error (kart/toast) — üçü de var.
- [ ] **Form:** RHF+zod; sunucu hata eşleme; submitting/disabled.
- [ ] **Misafir yüzey kararı:** var/yok; varsa manifest `misafirYuzey` + Katman 2 brand token uyumu + rate-limit/cooldown.
- [ ] **Görsel/medya:** public/private kararı (manifest) ile uyumlu (R2).
- [ ] **Tema:** light/dark her iki temada kontrol; sabit token kullanımı (uydurma renk yok — CLAUDE.md kuralı).
- [ ] **Sürüm/cache:** yeni sayfa SW/asset hash akışına uyumlu (özel cache hard-code yok).
- [ ] **Responsive & a11y:** mobil + ≥44px + focus ring + kontrast.

  