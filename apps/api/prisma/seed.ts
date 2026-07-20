/**
 * seed — görünür/canlı durum için demo veri + modül/şablon kayıtları.
 *
 * Üretilen:
 *   - module upsert: 'qr' (QR Menü), 'duyuru' (Duyurular)
 *   - email_template upsert: 'sifre_sifirlama', 'yeni_cihaz', 'sistem_uyarisi', '2fa_dogrulama_kodu'
 *   - 3 demo firma (tenant) + her birine 1 tenant_admin + 1 tenant_user
 *   - platform_admin kullanıcı (admin@kodbox.local, giriş hazır)
 *   - Köşe Kafe: entitlements + tenant_modules + grants + QR/duyuru demo verisi
 *   - Banu Kafe: duyuru entitlement
 *   - Deniz Restoran: qr entitlement (garson_cagri KAPALI — iç-özellik testi)
 *   - DEV şifreler: platform_admin = Admin1234!, Köşe Kafe = Kodbox123!
 *
 * Tüm işlemler bypass rolüyle (DATABASE_URL_ADMIN) yapılır: cross-tenant +
 * platform yazımı tek bypass mekanizmasıyla (SCHEMA.md §1.2). Idempotent.
 */
import { config as loadEnv } from "dotenv";
loadEnv();

import { PrismaClient } from "@prisma/client";
// import bcrypt from "bcryptjs"; // yalnız demo veri bloğunda kullanılır

const adminUrl = process.env.DATABASE_URL_ADMIN ?? process.env.DATABASE_URL;
const prisma = new PrismaClient({ datasources: { db: { url: adminUrl } } });

/*
// ======================================================================
// DEMO VERİLER — yalnız geliştirme ortamında kullanılır.
// Ana bloğu açmak için bu yorum bloğunun (satır 26'daki /* ile başlayan) kapanışını kaldır.
// ======================================================================

interface DemoFirma {
  ad: string;
  slug: string;
  limit: number;
}

const FIRMALAR: DemoFirma[] = [
  { ad: "Köşe Kafe", slug: "kosekafe", limit: 5 },
  { ad: "Banu Kafe", slug: "banukafe", limit: 2 },
  { ad: "Deniz Restoran", slug: "denizrestoran", limit: 4 },
];

interface FirmaState {
  tenantId: string;
  adminUserId: string;
  calisanUserId: string;
}
*/

async function main(): Promise<void> {
  // ---------------------------------------------------------------------------
  // PRODUCTION GUARD — yanlışlıkla prod DB'ye seed atmayı önler.
  // Atla: SEED_FORCE=true pnpm seed
  // ---------------------------------------------------------------------------
  if (process.env.NODE_ENV !== "development" && process.env.SEED_FORCE !== "true") {
    console.error(
      "HATA: Seed yalnız NODE_ENV=development ortamında çalışır.\n" +
      "      Prod'da zorlamak için: SEED_FORCE=true pnpm seed"
    );
    process.exit(1);
  }

  console.log("Seed başlıyor (bypass rolü)…");

  // ---------------------------------------------------------------------------
  // 0) Dev şifre hash'leri — bcryptjs (salt rounds=10)
  //     YALNIZ demo veri bloğu içinde kullanılır (yorum satırında).
  // ---------------------------------------------------------------------------
  // const platformAdminPass = await bcrypt.hash("Admin1234!", 10);
  // const tenantDevPass = await bcrypt.hash("Kodbox123!", 10);

  // ---------------------------------------------------------------------------
  // 1) Modül registry (module tablosu) — idempotent upsert
  // ---------------------------------------------------------------------------

  await prisma.module.upsert({
    where: { id: "qr" },
    update: { ad: "QR Menü", aktif: true },
    create: { id: "qr", ad: "QR Menü", aktif: true },
  });

  await prisma.module.upsert({
    where: { id: "duyuru" },
    update: { ad: "Duyurular", aktif: true },
    create: { id: "duyuru", ad: "Duyurular", aktif: true },
  });

  await prisma.module.upsert({
    where: { id: "randevu" },
    update: { ad: "Randevu", aktif: true },
    create: { id: "randevu", ad: "Randevu", aktif: true },
  });

  console.log("  ✓ Modüller upsert edildi (qr, duyuru, randevu)");

  // ---------------------------------------------------------------------------
  // 2) E-posta şablonları (email_template) — idempotent upsert
  // ---------------------------------------------------------------------------

  await prisma.emailTemplate.upsert({
    where: { anahtar: "sifre_sifirlama" },
    update: {},
    create: {
      anahtar: "sifre_sifirlama",
      ad: "Şifre Sıfırlama",
      subject: "Kodbox — Şifre Sıfırlama Talebi",
      html: `<!DOCTYPE html>
<html lang="tr">
<head><meta charset="UTF-8"><title>Şifre Sıfırlama</title></head>
<body style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:24px">
  <h2 style="color:#1e293b">Merhaba {{ad}},</h2>
  <p>Kodbox hesabınız için şifre sıfırlama talebinde bulundunuz.</p>
  <p>Yeni şifrenizi oluşturmak için aşağıdaki bağlantıya tıklayın:</p>
  <p style="margin:24px 0">
    <a href="{{link}}" style="background:#6d28d9;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;display:inline-block">
      Şifremi Sıfırla
    </a>
  </p>
  <p style="color:#64748b;font-size:14px">Bu bağlantı 1 saat geçerlidir. Talebi siz yapmadıysanız bu e-postayı yok sayın.</p>
</body>
</html>`,
      placeholders: ["{{ad}}", "{{link}}"],
    },
  });

  await prisma.emailTemplate.upsert({
    where: { anahtar: "yeni_cihaz" },
    update: {},
    create: {
      anahtar: "yeni_cihaz",
      ad: "Yeni Cihaz Girişi",
      subject: "Kodbox — Yeni Cihazdan Giriş Yapıldı",
      html: `<!DOCTYPE html>
<html lang="tr">
<head><meta charset="UTF-8"><title>Yeni Cihaz Girişi</title></head>
<body style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:24px">
  <h2 style="color:#1e293b">Merhaba {{ad}},</h2>
  <p>Kodbox hesabınıza yeni bir cihazdan giriş yapıldı.</p>
  <p>Bu girişi siz yapmadıysanız hesabınızı güvenceye almak için hemen şifrenizi sıfırlayın:</p>
  <p style="margin:24px 0">
    <a href="{{link}}" style="background:#dc2626;color:#fff;padding:12px 24px;border-radius:6px;text-decoration:none;display:inline-block">
      Şifremi Sıfırla
    </a>
  </p>
  <p style="color:#64748b;font-size:14px">Bu girişi siz yaptıysanız bu e-postayı yok sayabilirsiniz.</p>
</body>
</html>`,
      placeholders: ["{{ad}}", "{{link}}"],
    },
  });

  await prisma.emailTemplate.upsert({
    where: { anahtar: "sistem_uyarisi" },
    update: {},
    create: {
      anahtar: "sistem_uyarisi",
      ad: "Sistem Uyarısı",
      subject: "Kodbox — Sistem Uyarısı",
      html: `<!DOCTYPE html>
<html lang="tr">
<head><meta charset="UTF-8"><title>Sistem Uyarısı</title></head>
<body style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:24px">
  <h2 style="color:#b45309">Kodbox Sistem Uyarısı</h2>
  <p>Aşağıdaki sistem olayı tespit edildi:</p>
  <div style="background:#fef3c7;border:1px solid #f59e0b;border-radius:6px;padding:16px;margin:16px 0">
    <p style="margin:0;color:#92400e">{{mesaj}}</p>
  </div>
  <p style="color:#64748b;font-size:14px">Bu uyarı Kodbox platform izleme sistemi tarafından otomatik olarak gönderilmiştir.</p>
</body>
</html>`,
      placeholders: ["{{mesaj}}"],
    },
  });

  await prisma.emailTemplate.upsert({
    where: { anahtar: "2fa_dogrulama_kodu" },
    update: {},
    create: {
      anahtar: "2fa_dogrulama_kodu",
      ad: "2FA Doğrulama Kodu",
      subject: "Kodbox — Doğrulama Kodunuz",
      html: `<!DOCTYPE html>
<html lang="tr">
<head><meta charset="UTF-8"><title>Doğrulama Kodu</title></head>
<body style="font-family:sans-serif;max-width:600px;margin:0 auto;padding:24px">
  <h2 style="color:#1e293b">Merhaba {{ad}},</h2>
  <p>Hassas bir işlemi (2FA kaldırma, kurtarma kodu yenileme veya firma/modül silme) doğrulamak için istediğiniz kod:</p>
  <p style="margin:24px 0;text-align:center">
    <span style="display:inline-block;background:#f1f5f9;border:1px solid #cbd5e1;border-radius:8px;padding:16px 28px;font-size:28px;font-weight:700;letter-spacing:8px;color:#1e293b;font-family:monospace">{{kod}}</span>
  </p>
  <p style="color:#64748b;font-size:14px">Bu kod {{dakika}} dakika geçerlidir ve yalnız bir kez kullanılabilir. Kodu kimseyle paylaşmayın. Bu talebi siz yapmadıysanız hesabınızın şifresini değiştirin.</p>
</body>
</html>`,
      placeholders: ["{{ad}}", "{{kod}}", "{{dakika}}"],
    },
  });

  console.log(
    "  ✓ E-posta şablonları upsert edildi (sifre_sifirlama, yeni_cihaz, sistem_uyarisi, 2fa_dogrulama_kodu)"
  );

  // ======================================================================
  // AŞAĞIDAKİ DEMO VERİLER YORUM SATIRINDA — prod DB'ye kaçmasın diye.
  // Geliştirme ortamında ihtiyaç olursa /* ... */ bloğunu kaldır.
  // ======================================================================
  /*
  // ---------------------------------------------------------------------------
  // 3) Demo firmalar + kullanıcılar + audit_log
  // ---------------------------------------------------------------------------

  const firmaMap = new Map<string, FirmaState>();

  for (const f of FIRMALAR) {
    const tenant = await prisma.tenant.upsert({
      where: { slug: f.slug },
      update: { ad: f.ad, kullaniciLimiti: f.limit },
      create: {
        ad: f.ad,
        slug: f.slug,
        kullaniciLimiti: f.limit,
        durum: "aktif",
      },
    });

    const adminEposta = `admin@${f.slug}.local`;
    const userEposta = `calisan@${f.slug}.local`;

    const adminUser = await prisma.user.upsert({
      where: {
        // partial unique yok → manuel kontrol
        id: await idForEposta(adminEposta),
      },
      update: {},
      create: {
        tenantId: tenant.id,
        eposta: adminEposta,
        ad: `${f.ad} Yöneticisi`,
        rol: "tenant_admin",
        sifreHash: null, // kurulum bekliyor (demo dev şifre aşağıda set edilir)
      },
    });

    const calisanUser = await prisma.user.upsert({
      where: { id: await idForEposta(userEposta) },
      update: {},
      create: {
        tenantId: tenant.id,
        eposta: userEposta,
        ad: `${f.ad} Çalışanı`,
        rol: "tenant_user",
        sifreHash: null,
      },
    });

    await prisma.auditLog.createMany({
      data: [
        {
          tenantId: tenant.id,
          actorUserId: null,
          action: "core.firma.olustur",
          resourceType: "tenant",
          resourceId: tenant.id,
          newValue: { ad: f.ad, slug: f.slug } as never,
          isRlsBypass: true,
        },
        {
          tenantId: tenant.id,
          actorUserId: null,
          action: "core.kullanici.olustur",
          resourceType: "user",
          resourceId: adminUser.id,
          newValue: { eposta: adminEposta, rol: "tenant_admin" } as never,
          isRlsBypass: true,
        },
        {
          tenantId: tenant.id,
          actorUserId: null,
          action: "core.kullanici.olustur",
          resourceType: "user",
          resourceId: calisanUser.id,
          newValue: { eposta: userEposta, rol: "tenant_user" } as never,
          isRlsBypass: true,
        },
      ],
    });

    firmaMap.set(f.slug, {
      tenantId: tenant.id,
      adminUserId: adminUser.id,
      calisanUserId: calisanUser.id,
    });

    console.log(`  ✓ ${f.ad} (${f.slug}) — admin + çalışan + 3 audit`);
  }

  // ---------------------------------------------------------------------------
  // 4) Platform admin kullanıcısı — giriş hazır, tenant_id=null (SCHEMA.md §1.2)
  //    NOT: yalnız DEV seed; prod'da kurulum linki akışı kullanılır.
  // ---------------------------------------------------------------------------

  const platformAdminMevcut = await idForEposta("admin@kodbox.local");
  await prisma.user.upsert({
    where: { id: platformAdminMevcut },
    update: { sifreHash: platformAdminPass },
    create: {
      tenantId: null,
      eposta: "admin@kodbox.local",
      ad: "Platform Yöneticisi",
      rol: "platform_admin",
      sifreHash: platformAdminPass,
    },
  });

  console.log("  ✓ platform_admin upsert edildi (admin@kodbox.local)");

  // ---------------------------------------------------------------------------
  // 5) Dev şifreler — Köşe Kafe admin + çalışan için demo giriş şifresi
  //    NOT: yalnız DEV seed; prod'da şifre kurulum linki ile belirlenir.
  // ---------------------------------------------------------------------------

  const kosekafe = firmaMap.get("kosekafe")!;

  await prisma.user.update({
    where: { id: kosekafe.adminUserId },
    data: { sifreHash: tenantDevPass },
  });

  await prisma.user.update({
    where: { id: kosekafe.calisanUserId },
    data: { sifreHash: tenantDevPass },
  });

  console.log("  ✓ Köşe Kafe admin + çalışan dev şifresi set edildi");

  // ---------------------------------------------------------------------------
  // 6) Entitlements — firma hakları (super_admin verir; SCHEMA.md §2.3)
  //
  //   Köşe Kafe : qr.* + qr.garson_cagri.* + duyuru.*
  //               (QR + Duyuru açık; garson çağrı iç-özelliği açık)
  //   Banu Kafe : duyuru.*
  //               (yalnız Duyuru modülü)
  //   Deniz Restoran: qr.*
  //               (QR açık; garson çağrı iç-özelliği açık DEĞİL — test verisi)
  // ---------------------------------------------------------------------------

  const banukafe = firmaMap.get("banukafe")!;
  const denizrestoran = firmaMap.get("denizrestoran")!;

  const entitlementler: Array<{ tenantId: string; capabilityKey: string }> = [
    // Köşe Kafe
    { tenantId: kosekafe.tenantId, capabilityKey: "qr.*" },
    { tenantId: kosekafe.tenantId, capabilityKey: "qr.garson_cagri.*" },
    { tenantId: kosekafe.tenantId, capabilityKey: "duyuru.*" },
    // Banu Kafe
    { tenantId: banukafe.tenantId, capabilityKey: "duyuru.*" },
    // Deniz Restoran
    { tenantId: denizrestoran.tenantId, capabilityKey: "qr.*" },
  ];

  for (const e of entitlementler) {
    await prisma.entitlement.upsert({
      where: {
        tenantId_capabilityKey: {
          tenantId: e.tenantId,
          capabilityKey: e.capabilityKey,
        },
      },
      update: {},
      create: { tenantId: e.tenantId, capabilityKey: e.capabilityKey },
    });
  }

  console.log("  ✓ Entitlements upsert edildi (3 firma)");

  // ---------------------------------------------------------------------------
  // 7) tenant_module — firma-modül durum kayıtları (SCHEMA.md §2.2)
  // ---------------------------------------------------------------------------

  const modulKayitlari: Array<{ tenantId: string; moduleId: string }> = [
    { tenantId: kosekafe.tenantId, moduleId: "qr" },
    { tenantId: kosekafe.tenantId, moduleId: "duyuru" },
    { tenantId: banukafe.tenantId, moduleId: "duyuru" },
    { tenantId: denizrestoran.tenantId, moduleId: "qr" },
  ];

  for (const m of modulKayitlari) {
    await prisma.tenantModule.upsert({
      where: { tenantId_moduleId: { tenantId: m.tenantId, moduleId: m.moduleId } },
      update: { durum: "aktif" },
      create: { tenantId: m.tenantId, moduleId: m.moduleId, durum: "aktif" },
    });
  }

  console.log("  ✓ tenant_module kayıtları upsert edildi");

  // ---------------------------------------------------------------------------
  // 8) Grants — kullanıcı izinleri (firma_admin verir; SCHEMA.md §2.4)
  //
  //   Köşe Kafe tenant_admin : qr.* + duyuru.*
  //     (firma entitlement dahilinde; tüm QR + Duyuru işlemleri)
  //   Köşe Kafe tenant_user  : qr.urun.olustur + qr.urun.duzenle
  //     (SİL YOK — buton gizleme testi için)
  // ---------------------------------------------------------------------------

  const grantler: Array<{ tenantId: string; userId: string; capabilityKey: string }> = [
    // Köşe Kafe admin
    { tenantId: kosekafe.tenantId, userId: kosekafe.adminUserId, capabilityKey: "qr.*" },
    { tenantId: kosekafe.tenantId, userId: kosekafe.adminUserId, capabilityKey: "duyuru.*" },
    // Köşe Kafe çalışan (SİL yok)
    { tenantId: kosekafe.tenantId, userId: kosekafe.calisanUserId, capabilityKey: "qr.urun.olustur" },
    { tenantId: kosekafe.tenantId, userId: kosekafe.calisanUserId, capabilityKey: "qr.urun.duzenle" },
  ];

  for (const g of grantler) {
    await prisma.grant.upsert({
      where: {
        userId_capabilityKey: {
          userId: g.userId,
          capabilityKey: g.capabilityKey,
        },
      },
      update: {},
      create: {
        tenantId: g.tenantId,
        userId: g.userId,
        capabilityKey: g.capabilityKey,
      },
    });
  }

  console.log("  ✓ Grants upsert edildi (Köşe Kafe admin + çalışan)");

  // ---------------------------------------------------------------------------
  // 9) QR demo verisi — Köşe Kafe (bypass admin ile tenant_id vererek; RLS bypass)
  //    İdempotent: mevcut kayıt varsa atla.
  // ---------------------------------------------------------------------------

  const mevcutKategoriSayisi = await prisma.qrKategori.count({
    where: { tenantId: kosekafe.tenantId, deletedAt: null },
  });

  if (mevcutKategoriSayisi === 0) {
    // 2-3 kategori
    const kategoriSicakIcecek = await prisma.qrKategori.create({
      data: {
        tenantId: kosekafe.tenantId,
        ad: "Sıcak İçecekler",
        sira: 1,
        gorunur: true,
      },
    });

    const kategoriSogukIcecek = await prisma.qrKategori.create({
      data: {
        tenantId: kosekafe.tenantId,
        ad: "Soğuk İçecekler",
        sira: 2,
        gorunur: true,
      },
    });

    const kategoriAtistirmalik = await prisma.qrKategori.create({
      data: {
        tenantId: kosekafe.tenantId,
        ad: "Atıştırmalıklar",
        sira: 3,
        gorunur: true,
      },
    });

    // Ürünler
    await prisma.qrUrun.createMany({
      data: [
        {
          tenantId: kosekafe.tenantId,
          kategoriId: kategoriSicakIcecek.id,
          ad: "Türk Kahvesi",
          aciklama: "Geleneksel Türk kahvesi",
          fiyat: 45.0,
          durum: "gorunur",
          sira: 1,
        },
        {
          tenantId: kosekafe.tenantId,
          kategoriId: kategoriSicakIcecek.id,
          ad: "Çay",
          aciklama: "Demlik çay",
          fiyat: 25.0,
          durum: "gorunur",
          sira: 2,
        },
        {
          tenantId: kosekafe.tenantId,
          kategoriId: kategoriSicakIcecek.id,
          ad: "Filtre Kahve",
          aciklama: "Günlük taze çekilmiş",
          fiyat: 55.0,
          durum: "gorunur",
          sira: 3,
        },
        {
          tenantId: kosekafe.tenantId,
          kategoriId: kategoriSogukIcecek.id,
          ad: "Buzlu Kahve",
          aciklama: "Soğuk demlenmiş kahve",
          fiyat: 65.0,
          durum: "gorunur",
          sira: 1,
        },
        {
          tenantId: kosekafe.tenantId,
          kategoriId: kategoriSogukIcecek.id,
          ad: "Limonata",
          aciklama: "Taze sıkılmış limon",
          fiyat: 50.0,
          durum: "gorunur",
          sira: 2,
        },
        {
          tenantId: kosekafe.tenantId,
          kategoriId: kategoriAtistirmalik.id,
          ad: "Karışık Kuru Yemiş",
          aciklama: "Günlük taze",
          fiyat: 80.0,
          durum: "gorunur",
          sira: 1,
        },
        {
          tenantId: kosekafe.tenantId,
          kategoriId: kategoriAtistirmalik.id,
          ad: "Peynirli Tost",
          aciklama: "Kaşarlı tost",
          fiyat: 75.0,
          durum: "gorunur",
          sira: 2,
        },
      ],
    });

    console.log(
      "  ✓ Köşe Kafe QR kategorileri + ürünleri oluşturuldu (3 kategori, 7 ürün)"
    );
  } else {
    console.log(
      `  ℹ Köşe Kafe QR kategorileri zaten var (${mevcutKategoriSayisi}), atlandı`
    );
  }

  // 1 masa (idempotent: tenant_id + masa_kodu unique)
  await prisma.qrMasa.upsert({
    where: { tenantId_masaKodu: { tenantId: kosekafe.tenantId, masaKodu: "masa-01" } },
    update: {},
    create: {
      tenantId: kosekafe.tenantId,
      ad: "Masa 1",
      masaKodu: "masa-01",
    },
  });

  console.log("  ✓ Köşe Kafe qr_masa upsert edildi (masa-01)");

  // ---------------------------------------------------------------------------
  // 10) Duyuru demo verisi — Köşe Kafe (aktif; cross-module kapı testi için)
  //     İdempotent: başlık + tenantId ile kontrol et.
  // ---------------------------------------------------------------------------

  const mevcutDuyuruSayisi = await prisma.duyuru.count({
    where: {
      tenantId: kosekafe.tenantId,
      deletedAt: null,
    },
  });

  if (mevcutDuyuruSayisi === 0) {
    await prisma.duyuru.create({
      data: {
        tenantId: kosekafe.tenantId,
        baslik: "Hoş Geldiniz!",
        icerik:
          "Köşe Kafe'ye hoş geldiniz. Yeni sezonluk menümüzü incelemeyi unutmayın. Lezzetli anlar dileriz!",
        durum: "aktif",
      },
    });

    console.log("  ✓ Köşe Kafe duyuru oluşturuldu (aktif)");
  } else {
    console.log(
      `  ℹ Köşe Kafe duyurusu zaten var (${mevcutDuyuruSayisi}), atlandı`
    );
  }

  // ---------------------------------------------------------------------------
  // Özet
  // ---------------------------------------------------------------------------

  const toplamFirma = await prisma.tenant.count();
  const toplamUser = await prisma.user.count();
  const toplamEntitlement = await prisma.entitlement.count();
  const toplamGrant = await prisma.grant.count();

  console.log(
    `Seed tamam. Firma: ${toplamFirma}, Kullanıcı: ${toplamUser}, Entitlement: ${toplamEntitlement}, Grant: ${toplamGrant}.`
  );

  // ---------------------------------------------------------------------------
  // DEV giriş bilgileri (SADECE geliştirme ortamı — prod'da kurulum linki!)
  // ---------------------------------------------------------------------------

  console.log("\n--- DEV GİRİŞ BİLGİLERİ (yalnız local/dev) ---");
  console.log("Platform Admin : admin@kodbox.local  / Admin1234!");
  console.log("Köşe Kafe Admin: admin@kosekafe.local / Kodbox123!");
  console.log("Köşe Kafe User : calisan@kosekafe.local / Kodbox123!");
  console.log("--------------------------------------------------");
  */
  // ======================================================================
  // DEMO VERİ BLOĞU SONU
  // ======================================================================
}

/**
 * Partial-unique e-posta (deleted_at IS NULL) Prisma upsert where'inde doğrudan
 * kullanılamaz; mevcut aktif kaydın id'sini bul, yoksa rastgele yeni uuid döndür
 * (create dalına düşsün).
 */
  // DEMO VERİLER yorum satırında olduğu için kullanılmıyor.
  /*
  async function idForEposta(eposta: string): Promise<string> {
    const mevcut = await prisma.user.findFirst({
      where: { eposta, deletedAt: null },
      select: { id: true },
    });
    return mevcut?.id ?? "00000000-0000-0000-0000-000000000000";
  }
  */

main()
  .catch((err) => {
    console.error("Seed hata:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
