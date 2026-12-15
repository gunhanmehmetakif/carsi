# Çarşı

Küçük işletmeler için modüler, çok firmalı bir yönetim platformu. Platform yeni modül eklemek için kuruldu: her modül kendi klasöründe yaşar, bir manifestle kendini tanıtır; platform yöneticisi de her firmaya yalnız ihtiyacı olan modülleri açar. Şu an hazır modüller QR menü, randevu, duyuru ve müşteri bulma. Firma verileri veritabanı seviyesinde birbirinden ayrı.

![NestJS 11](https://img.shields.io/badge/NestJS-11-E0234E) ![Next.js 15](https://img.shields.io/badge/Next.js-15-black) ![React 19](https://img.shields.io/badge/React-19-61DAFB) ![TypeScript](https://img.shields.io/badge/TypeScript-blue) ![Prisma 6](https://img.shields.io/badge/Prisma-6-2D3748) ![PostgreSQL RLS](https://img.shields.io/badge/PostgreSQL-RLS-4169E1) ![Redis](https://img.shields.io/badge/Redis-BullMQ-DC382D) ![Lisans MIT](https://img.shields.io/badge/Lisans-MIT-green)

![Çarşı](docs/vitrin/01-kapak.png)

## Ne işe yarar

Bir kafe QR menüsünü, bir diş kliniği randevularını, bir satış ekibi potansiyel müşteri listesini ayrı ayrı programlarla yönetiyor. Çarşı bunları tek platformda toplar. Adı da buradan geliyor: bir çarşıda bütün dükkânlar aynı çatının altındadır ama her birinin kendi kepengi vardır.

## Nasıl çalışır

![Platform yöneticisi firmayı açar, firma yöneticisi ekibini davet eder, her çalışan yalnız yetkili olduğu bölümü görür](docs/vitrin/02-nasil.png)

Platform yöneticisi firmayı açar ve hangi modülleri kullanacağını seçer. Firma yöneticisi çalışanlarını davet eder. Her çalışan yalnız yetkisi olan ekranları görür; yetkiler modül ve işlem bazındadır (`randevu.randevu.olustur` gibi).

## Modül sistemi

![Yeni modül, yeni dükkân](docs/vitrin/07-modul-sistemi.png)

Çarşı'nın çekirdeği iş bilmez; işi modüller yapar. Yeni bir modül (stok, sadakat kartı, sipariş, vardiya...) eklemek için çekirdeğe dokunulmaz:

1. Backend'de `apps/api/src/modules/<modul>/`, frontend'de `apps/web/src/modules/<modul>/` klasörü açılır.
2. Bir **manifest** yazılır: modülün adı, menüsü, yetkileri (`stok.urun.ekle` gibi), tabloları, anlık olayları, şifrelenecek alanları, varsa misafire açık yüzeyi.
3. Tablolar RLS'li migration ile eklenir (şablonu hazır; politika yoksa erişim kapalı başlar).
4. Manifest API ve web tarafındaki kayıt listelerine eklenir, modül seed'e bir satırla kaydedilir.

Bundan sonra platform modülü kendiliğinden tanır: platform yöneticisi onu istediği firmaya tek anahtarla açar, firma yöneticisi çalışanlarına yetkisini verir, menüde görünür. Her modül aynı standardı izler ve platformun ortak parçalarını hazır kullanır: firma bazlı ayar şeması, platform ayarı ve kota, işlem günlüğü ve rapor, modül ana sayfası (nabız), firmanın sitesine açılan dış API ve API anahtarı yönetimi, harici hesap bağlantıları. Kurallar ve kontrol listesi: [`dosyalar/MODULE-STANDARD.md`](dosyalar/MODULE-STANDARD.md).

## Hazır modüller

Aşağıdaki kayıtlar ve ekranlar uygulamanın kendisinden, uydurma veriyle alındı. Firmalar, kişiler, telefonlar ve e-posta adresleri gerçek değildir; menü fotoğrafları yapay zekâ ile üretildi.

### QR Menü

![Masadan menüye, menüden garsona](docs/vitrin/03-qr-menu.png)

Kategori ve ürün yönetimi (görsel, fiyat, tükendi durumu), masa başına QR kod (indir/yazdır), misafirin telefonunda açılan menü, masadan garson çağırma (panelde anlık bildirim ve ses).

Solda misafirin telefonu, sağda kafenin paneli: misafir menüde gezinir, "Garson Çağır"a basar, çağrı panele anında düşer.

![QR menüden garson çağırma](docs/vitrin/anim-qr.gif)

| | |
|---|---|
| ![QR menü özeti](docs/screenshots/20-qr-ozet.png)<br>QR menü özeti | ![Ürünler](docs/screenshots/21-qr-urunler.png)<br>Ürünler |
| ![Masalar ve QR kodları](docs/screenshots/22-qr-masalar.png)<br>Masalar ve QR kodları | ![Garson çağrıları](docs/screenshots/24-qr-garson-cagri.png)<br>Garson çağrıları |
| ![Misafir menüsü](docs/screenshots/40-mobil-qr-menu.png)<br>Misafir menüsü | ![Misafir menüsü: kategori](docs/screenshots/43-mobil-qr-tatlilar.png)<br>Misafir menüsü: kategori |

### Randevu

![Randevu kendiliğinden takvime düşer](docs/vitrin/04-randevu.png)

Haftalık çalışma saatleri (öğle arası dahil), tatil günleri, çalışan ve sebep tanımları, etiketler. Takvim ve gün görünümü, randevu talepleri, onay/ret, tamamlandı/gelmedi işaretleme, gelmeme oranı ve sebep dağılımı raporu. Firmanın kendi web sitesi için API anahtarı ve Cloudflare Turnstile ile korunan herkese açık randevu API'si, n8n otomasyonları için ayrı uçlar. KVKK aydınlatma ve açık rıza metinleri sürümlü saklanır.

Klinik yöneticisi yarına randevu ekler (sebep, müsait saat, etiket, KVKK onayı), randevu takvime düşer, sonra rapora geçer.

![Randevu ekleme ve rapor](docs/vitrin/anim-randevu.gif)

| | |
|---|---|
| ![Takvim](docs/screenshots/11-randevu-takvim.png)<br>Takvim | ![Tüm randevular](docs/screenshots/12-randevu-liste.png)<br>Tüm randevular |
| ![Rapor](docs/screenshots/13-randevu-rapor.png)<br>Rapor | ![Ayarlar](docs/screenshots/14-randevu-ayarlar.png)<br>Ayarlar |
| ![Telefonda randevu](docs/screenshots/42-mobil-randevu.png)<br>Telefonda randevu |  |

### Duyurular

Taslak/aktif duyurular; aktif olanlar QR menünün üstünde misafire görünür. Kayıtta kafe yeni bir duyuru yayınlıyor, misafirin menüsü yenilenince duyuru en üstte çıkıyor.

![Duyuru yayınlama](docs/vitrin/anim-duyuru.gif)

![Duyurular](docs/screenshots/23-duyurular.png)

### Müşteri Bulma

Sektör ve il/ilçe seçilerek Google Maps üzerinden işletme araması (SerpAPI), web sitesinden e-posta, telefon ve sosyal medya hesabı toplama, arama geçmişi, Excel/CSV dışa aktarma, aylık kota. Kayıtta yeni arama formu ve önceki bir aramanın sonuçları görünüyor (SerpAPI anahtarı olmadan çekildiği için arama gönderilmedi).

![Müşteri bulma](docs/vitrin/anim-mb.gif)

| | |
|---|---|
| ![Özet](docs/screenshots/30-musteri-bulma.png)<br>Özet | ![Arama geçmişi](docs/screenshots/31-musteri-gecmis.png)<br>Arama geçmişi |
| ![Sonuçlar ve dışa aktarma](docs/screenshots/33-musteri-sonuc.png)<br>Sonuçlar ve dışa aktarma |  |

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

Platform yöneticisi yeni bir firma açar ve ona QR Menü ile Duyurular modüllerini verir:

![Yeni firma ve modül açma](docs/vitrin/anim-firma.gif)

| | |
|---|---|
| ![Platform: genel bakış](docs/screenshots/02-admin-ozet.png)<br>Platform: genel bakış | ![Platform: firmalar](docs/screenshots/03-admin-firmalar.png)<br>Platform: firmalar |
| ![Firmaya modül açma](docs/screenshots/06-admin-firma-moduller.png)<br>Firmaya modül açma | ![Platform: modüller](docs/screenshots/04-admin-moduller.png)<br>Platform: modüller |
| ![Audit log](docs/screenshots/05-admin-audit.png)<br>Audit log | ![Firma paneli](docs/screenshots/10-panel-ozet.png)<br>Firma paneli |
| ![Kullanıcılar](docs/screenshots/32-kullanicilar.png)<br>Kullanıcılar | ![Giriş](docs/screenshots/01-giris.png)<br>Giriş |
| ![Telefonda giriş](docs/screenshots/41-mobil-giris.png)<br>Telefonda giriş |  |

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
