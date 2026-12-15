# Çarşı

Küçük işletmeler için modüler, çok firmalı bir yönetim platformu. Her firma yalnız ihtiyacı olan modülleri açar: QR menü, randevu, duyuru, müşteri bulma. Hepsi tek panelde, firma verileri veritabanı seviyesinde birbirinden ayrı.

![NestJS 11](https://img.shields.io/badge/NestJS-11-E0234E) ![Next.js 15](https://img.shields.io/badge/Next.js-15-black) ![React 19](https://img.shields.io/badge/React-19-61DAFB) ![TypeScript](https://img.shields.io/badge/TypeScript-blue) ![Prisma 6](https://img.shields.io/badge/Prisma-6-2D3748) ![PostgreSQL RLS](https://img.shields.io/badge/PostgreSQL-RLS-4169E1) ![Redis](https://img.shields.io/badge/Redis-BullMQ-DC382D) ![Lisans MIT](https://img.shields.io/badge/Lisans-MIT-green)

![Çarşı](docs/vitrin/01-kapak.png)

## Ne işe yarar

Bir kafe QR menüsünü, bir diş kliniği randevularını, bir satış ekibi potansiyel müşteri listesini ayrı ayrı programlarla yönetiyor. Çarşı bunları tek platformda toplar. Adı da buradan geliyor: bir çarşıda bütün dükkânlar aynı çatının altındadır ama her birinin kendi kepengi vardır.

## Nasıl çalışır

![Platform yöneticisi firmayı açar, firma yöneticisi ekibini davet eder, her çalışan yalnız yetkili olduğu bölümü görür](docs/vitrin/02-nasil.png)

Platform yöneticisi firmayı açar ve hangi modülleri kullanacağını seçer. Firma yöneticisi çalışanlarını davet eder. Her çalışan yalnız yetkisi olan ekranları görür; yetkiler modül ve işlem bazındadır (`randevu.randevu.olustur` gibi).

## Modüller

### QR Menü

![Masadan menüye, menüden garsona](docs/vitrin/03-qr-menu.png)

Kategori ve ürün yönetimi (görsel, fiyat, tükendi durumu), masa başına QR kod (indir/yazdır), misafirin telefonunda açılan menü, masadan garson çağırma (panelde anlık bildirim ve ses).

### Randevu

![Randevu kendiliğinden takvime düşer](docs/vitrin/04-randevu.png)

Haftalık çalışma saatleri (öğle arası dahil), tatil günleri, çalışan ve sebep tanımları, etiketler. Takvim ve gün görünümü, randevu talepleri, onay/ret, tamamlandı/gelmedi işaretleme, gelmeme oranı ve sebep dağılımı raporu. Firmanın kendi web sitesi için API anahtarı ve Cloudflare Turnstile ile korunan herkese açık randevu API'si, n8n otomasyonları için ayrı uçlar. KVKK aydınlatma ve açık rıza metinleri sürümlü saklanır.

Uygulamanın kendisinden, uydurma veriyle bir kayıt: klinik yöneticisi yarına randevu ekler (sebep, müsait saat, etiket, KVKK onayı), randevu takvime düşer, sonra rapora geçer.

![Randevu ekleme ve rapor](docs/vitrin/anim-randevu.gif)

### Duyurular

Taslak/aktif duyurular; aktif olanlar QR menünün üstünde misafire görünür.

### Müşteri Bulma

Sektör ve il/ilçe seçilerek Google Maps üzerinden işletme araması (SerpAPI), web sitesinden e-posta, telefon ve sosyal medya hesabı toplama, arama geçmişi, Excel/CSV dışa aktarma, aylık kota.

## Platform

![Her firmanın kendi kepengi](docs/vitrin/05-izolasyon.png)

Firmalar aynı veritabanını paylaşır ama birbirinin verisini göremez. Bu kural uygulama kodunda değil PostgreSQL'in satır düzeyi güvenliğinde (RLS) uygulanır; kodda bir filtre unutulsa bile başka firmanın satırı dönmez.

- Üç katman: platform yöneticisi, firma yöneticisi, firma çalışanı
- Platform yöneticisi işlemleri ayrı rolle yapılır ve audit log'a "RLS bypass" olarak düşer
- Kişisel veriler için zarf şifreleme: firma başına veri anahtarı, ortam değişkenindeki ana anahtarla (KEK) sarılır, sürümlü anahtar döndürme
- Giriş, dönen yenileme belirteci, iki adımlı doğrulama (TOTP), oturum listesi ve uzaktan kapatma
- Audit log, çöp kutusu (silinenler süreli saklanır), Web Push ve uygulama içi bildirimler
- Modüller kendini kaydeder: her modül bir manifest ile menüsünü, yetkilerini ve misafir yüzeyini bildirir
- Telefonda alt menü ile çalışan panel

## Ekranlar

<details>
<summary>Bütün ekran görüntüleri</summary>

Görüntülerdeki firmalar, kişiler, telefonlar ve e-posta adresleri uydurmadır. Menü fotoğrafları yapay zekâ ile üretildi.

| | |
|---|---|
| ![Giriş](docs/screenshots/01-giris.png) | ![Platform: firmalar](docs/screenshots/03-admin-firmalar.png) |
| ![Platform: modüller](docs/screenshots/04-admin-moduller.png) | ![Firma paneli](docs/screenshots/10-panel-ozet.png) |
| ![Randevu takvimi](docs/screenshots/11-randevu-takvim.png) | ![Tüm randevular](docs/screenshots/12-randevu-liste.png) |
| ![Randevu raporu](docs/screenshots/13-randevu-rapor.png) | ![Randevu ayarları](docs/screenshots/14-randevu-ayarlar.png) |
| ![QR menü özeti](docs/screenshots/20-qr-ozet.png) | ![Ürünler](docs/screenshots/21-qr-urunler.png) |
| ![Masalar ve QR kodları](docs/screenshots/22-qr-masalar.png) | ![Duyurular](docs/screenshots/23-duyurular.png) |
| ![Müşteri bulma](docs/screenshots/30-musteri-bulma.png) | ![Arama geçmişi](docs/screenshots/31-musteri-gecmis.png) |
| ![Kullanıcılar](docs/screenshots/32-kullanicilar.png) | ![Misafir QR menüsü](docs/screenshots/40-mobil-qr-menu.png) |
| ![Telefonda giriş](docs/screenshots/41-mobil-giris.png) | ![Telefonda randevu](docs/screenshots/42-mobil-randevu.png) |

</details>

## Teknolojiler

| Katman | Teknoloji |
|---|---|
| API | NestJS 11, TypeScript, zod, Socket.IO, BullMQ |
| Veri | PostgreSQL 16 (RLS), Prisma 6, Redis 7 |
| Arayüz | Next.js 15 (App Router), React 19, Tailwind CSS, TanStack Query |
| Dosya | S3 uyumlu depolama (Cloudflare R2) |
| Monorepo | pnpm, Turborepo |
| Test | Jest (gerçek PostgreSQL ile RLS ve e2e testleri) |

## Kurulum

Gereksinimler: Node.js 20-22, pnpm 9, Docker.

```bash
pnpm install
docker compose up -d                        # PostgreSQL (5544) + Redis (6399)
cp .env.example apps/api/.env
```

`apps/api/.env` içinde `CARSI_KEK_V1` değerini doldurun (`openssl rand -hex 32`); bu anahtar olmadan API açılmaz. Arayüz için aynı dosyadaki `NEXT_PUBLIC_*` satırlarını `apps/web/.env.local` dosyasına kopyalayın.

```bash
pnpm --filter @carsi/api migrate:deploy    # şema + RLS politikaları
pnpm --filter @carsi/api seed              # modüller ve e-posta şablonları
pnpm --filter @carsi/api create-admin --email=admin@example.com --ad="Ayşe Yılmaz"
pnpm dev                                    # API :3001, arayüz :3000
```

`create-admin` ilk platform yöneticisi için bir kurulum bağlantısı yazdırır; şifre o bağlantıdan belirlenir. Sonra panelden firma açılır, modülleri seçilir ve firma yöneticisi davet edilir.

İsteğe bağlı servisler: Web Push için `VAPID_*`, şifre sıfırlama e-postaları için `MAIL_WEBHOOK_URL` (ör. bir n8n akışı), Müşteri Bulma için `SERPAPI_KEY`, herkese açık randevu API'si için `TURNSTILE_SECRET_KEY`, görsel yükleme için `R2_*`. Boş bırakılanlar ilgili özelliği kapatır.

Misafir QR menüsü alt alan adıyla çalışır (`qr.<alan-adı>/<firma>/menu/<masa>`). Yerelde `NEXT_PUBLIC_APP_DOMAIN="lvh.me"` verip `http://qr.lvh.me:3000/...` adresini kullanabilirsiniz.

## Komutlar

| Komut | Ne yapar |
|---|---|
| `pnpm dev` | API ve arayüzü birlikte başlatır |
| `pnpm build` | Bütün paketleri derler |
| `pnpm typecheck` | TypeScript kontrolü |
| `pnpm --filter @carsi/api test` | API testleri (Docker'daki PostgreSQL gerekir) |
| `pnpm --filter @carsi/api migrate:deploy` | Migration'ları uygular |

## Proje yapısı

```
apps/
  api/                  NestJS
    prisma/             Şema, migration'lar (RLS SQL'i dahil), seed
    src/core/           auth, tenant (RLS bağlamı), crypto, platform, bildirim, dosya, audit
    src/modules/        randevu, qr-menu, duyuru, musteri-bulma
    test/               RLS ve e2e testleri
  web/                  Next.js
    src/app/            (admin) platform, (panel) firma, (public) misafir, (auth) giriş
packages/
  capability/           Yetki anahtarları ve eşleştirme
  module-contract/      Modül manifest tipi
  shared-types/         API sözleşmesi ve ortak tipler
dosyalar/               Mimari dokümanlar: BACKEND, FRONTEND, SCHEMA, SECURITY, KVKK, MODULE-STANDARD, DEPLOY
```

Yeni bir modül eklemenin kuralları `dosyalar/MODULE-STANDARD.md`, sunucuya kurulum `dosyalar/DEPLOY.md` ve `dosyalar/DEPLOY-COOLIFY.md` içinde.

## Lisans

[MIT](LICENSE)
