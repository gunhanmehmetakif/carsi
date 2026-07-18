/**
 * CryptoService — saf birim testleri (DB istemez; tenant_dek sahte bir Map ile taklit edilir).
 *
 * Burada test edilen şey "kripto kütüphanesi çalışıyor mu" değil, planın SECURITY.md §13'te
 * verdiği DAVRANIŞ SÖZLERİ:
 *   1. Round-trip — şifrele/çöz aynı metni verir.
 *   2. AAD — ciphertext ait olduğu satıra/kolona/firmaya bağlıdır; taşınırsa çözme REDDEDİLİR.
 *   3. Firmalar arası korelasyon yok — aynı telefon farklı firmalarda FARKLI hmac üretir.
 *   4. Blind index deterministiktir (yoksa eşitlik araması çalışmaz).
 *   5. KEK yoksa sistem AÇILMAZ (sessizce zayıf anahtara düşmez — eski TOTP hatası).
 *   6. DEK cache'lenir → fetch (ve audit'i) nadirdir; asıl sıcak yol coz() DB'ye gitmez.
 *   7. DB'ye erişen okuyamaz — depolanan değer düz metni içermez ve KEK'siz çözülemez.
 */
import { CryptoService, type AadAlanKimligi } from "./crypto.service";
import { EnvKekProvider } from "./kek-provider";
import type { PrismaService } from "../prisma/prisma.service";
import type { RlsBypassService } from "../tenant/rls-bypass.service";

const KEK_A = "a".repeat(64);
const KEK_B = "b".repeat(64);

const FIRMA_A = "11111111-1111-1111-1111-111111111111";
const FIRMA_B = "22222222-2222-2222-2222-222222222222";

interface DekSatir {
  tenantId: string | null;
  dekSifreli: string;
  kekVersiyon: number;
}

/**
 * tenant_dek'i taklit eden sahte bypass servisi.
 * `auditKayitlari` ile "DEK fetch kaç kez audit'lendi" sayılır (iddia #6).
 */
function sahteOrtam(kekEnv: Record<string, string> = { KODBOX_KEK_V1: KEK_A }) {
  const tablo: DekSatir[] = [];
  const auditKayitlari: string[] = [];

  const admin = {
    tenantDek: {
      findFirst: async ({ where }: { where: { tenantId: string | null } }) =>
        tablo.find((s) => s.tenantId === where.tenantId) ?? null,
      create: async ({ data }: { data: DekSatir }) => {
        // Gerçek şemadaki benzersizlik indekslerini taklit et (firma + platform tekliği).
        if (tablo.some((s) => s.tenantId === data.tenantId)) {
          throw Object.assign(new Error("Unique constraint"), { code: "P2002" });
        }
        tablo.push({ ...data });
        return data;
      },
    },
  };

  const rlsBypass = {
    run: async (
      meta: { action: string },
      work: (a: unknown) => Promise<unknown>,
    ) => {
      const sonuc = await work(admin);
      auditKayitlari.push(meta.action);
      return sonuc;
    },
  } as unknown as RlsBypassService;

  const service = new CryptoService(
    {} as PrismaService,
    rlsBypass,
    new EnvKekProvider(kekEnv as NodeJS.ProcessEnv),
  );

  return { service, tablo, auditKayitlari };
}

const alan = (satirId: string): AadAlanKimligi => ({
  tablo: "randevu",
  kolon: "kisi_telefon_sifreli",
  satirId,
});

describe("CryptoService — envelope encryption (SECURITY.md §13)", () => {
  // -------------------------------------------------------------------------
  it("1. round-trip: şifrelenen metin aynen geri çözülür", async () => {
    const { service } = sahteOrtam();
    const id = service.yeniSatirId();

    const sifreli = await service.sifrele(FIRMA_A, alan(id), "05321234567");

    expect(await service.coz(FIRMA_A, alan(id), sifreli)).toBe("05321234567");
  });

  it("1b. aynı metin her seferinde FARKLI ciphertext üretir (rastgele IV)", async () => {
    const { service } = sahteOrtam();
    const id = service.yeniSatirId();

    const a = await service.sifrele(FIRMA_A, alan(id), "05321234567");
    const b = await service.sifrele(FIRMA_A, alan(id), "05321234567");

    // Bu yüzden şifreli kolonda `where` eşitliği çalışmaz → blind index gerekir.
    expect(a).not.toBe(b);
  });

  // -------------------------------------------------------------------------
  // AAD — ciphertext ait olduğu yere bağlıdır
  // -------------------------------------------------------------------------
  it("2a. AAD: ciphertext BAŞKA SATIRA taşınırsa çözme reddedilir", async () => {
    const { service } = sahteOrtam();
    const satir1 = service.yeniSatirId();
    const satir2 = service.yeniSatirId();

    const sifreli = await service.sifrele(FIRMA_A, alan(satir1), "05321234567");

    // DB'ye yazma erişimi olan biri iki müşterinin telefonunu takas etmeye çalışıyor.
    await expect(service.coz(FIRMA_A, alan(satir2), sifreli)).rejects.toThrow(
      /Şifre çözme başarısız/,
    );
  });

  it("2b. AAD: ciphertext BAŞKA KOLONA taşınırsa çözme reddedilir", async () => {
    const { service } = sahteOrtam();
    const id = service.yeniSatirId();

    const sifreli = await service.sifrele(FIRMA_A, alan(id), "05321234567");

    await expect(
      service.coz(
        FIRMA_A,
        { tablo: "randevu", kolon: "kisi_ad_sifreli", satirId: id },
        sifreli,
      ),
    ).rejects.toThrow(/Şifre çözme başarısız/);
  });

  it("2c. AAD: ciphertext BAŞKA FİRMAYA taşınırsa çözme reddedilir", async () => {
    const { service } = sahteOrtam();
    const id = service.yeniSatirId();

    const sifreli = await service.sifrele(FIRMA_A, alan(id), "05321234567");

    // Firma B'nin DEK'i zaten farklı; AAD ikinci savunma katmanı.
    await expect(service.coz(FIRMA_B, alan(id), sifreli)).rejects.toThrow(
      /Şifre çözme başarısız/,
    );
  });

  it("2d. kurcalanmış ciphertext sessizce yanlış veri DÖNMEZ, hata fırlatır", async () => {
    const { service } = sahteOrtam();
    const id = service.yeniSatirId();
    const sifreli = await service.sifrele(FIRMA_A, alan(id), "05321234567");

    const parcalar = sifreli.split(":");
    parcalar[3] = parcalar[3]!.replace(/^./, (c) => (c === "a" ? "b" : "a"));

    await expect(
      service.coz(FIRMA_A, alan(id), parcalar.join(":")),
    ).rejects.toThrow(/Şifre çözme başarısız/);
  });

  // -------------------------------------------------------------------------
  // Blind index — firmalar arası korelasyon
  // -------------------------------------------------------------------------
  it("3. AYNI telefon FARKLI firmalarda FARKLI hmac üretir (korelasyon yok)", async () => {
    const { service } = sahteOrtam();
    const telefon = "05321234567";

    const hmacA = await service.hmacHesapla(FIRMA_A, "randevu.telefon", telefon);
    const hmacB = await service.hmacHesapla(FIRMA_B, "randevu.telefon", telefon);

    // Tek global pepper kullanılsaydı bunlar EŞİT olurdu ve DB'yi ele geçiren biri
    // "bu numara hem X kliniğinde hem Y merkezinde" korelasyonunu kurabilirdi.
    expect(hmacA).not.toBe(hmacB);
  });

  it("3b. aynı firmada aynı telefon AYNI hmac'i üretir (eşitlik araması çalışır)", async () => {
    const { service } = sahteOrtam();

    const bir = await service.hmacHesapla(FIRMA_A, "randevu.telefon", "05321234567");
    const iki = await service.hmacHesapla(FIRMA_A, "randevu.telefon", "05321234567");

    expect(bir).toBe(iki);
    expect(bir).toMatch(/^[0-9a-f]{64}$/);
  });

  it("3c. farklı `amac` farklı subkey türetir (bir alanın index'i diğerini açmaz)", async () => {
    const { service } = sahteOrtam();

    const telefonIdx = await service.hmacHesapla(FIRMA_A, "randevu.telefon", "ayni-deger");
    const epostaIdx = await service.hmacHesapla(FIRMA_A, "randevu.eposta", "ayni-deger");

    expect(telefonIdx).not.toBe(epostaIdx);
  });

  // -------------------------------------------------------------------------
  // KEK — fail-fast
  // -------------------------------------------------------------------------
  it("5a. KEK yoksa sistem açılmaz (sıfır anahtara DÜŞMEZ)", () => {
    expect(() => new EnvKekProvider({} as NodeJS.ProcessEnv)).toThrow(
      /Şifreleme anahtarı yok/,
    );
  });

  it("5b. geçersiz uzunlukta KEK reddedilir (eski TOTP_ENC_KEY gibi bir değer)", () => {
    expect(
      () =>
        new EnvKekProvider({
          KODBOX_KEK_V1: "dev-totp-encryption-key-change-me-32b",
        } as NodeJS.ProcessEnv),
    ).toThrow(/64 hex karakter olmalı/);
  });

  it("5c. aktif KEK sürümü tanımlı değilse boot reddedilir", () => {
    expect(
      () =>
        new EnvKekProvider({
          KODBOX_KEK_V1: KEK_A,
          KODBOX_KEK_AKTIF_VERSIYON: "2",
        } as NodeJS.ProcessEnv),
    ).toThrow(/tanımlı değil/);
  });

  // -------------------------------------------------------------------------
  // DEK cache + audit
  // -------------------------------------------------------------------------
  it("6. DEK cache'lenir: ilk erişim DB'ye gider ve audit'lenir, sonrakiler GİTMEZ", async () => {
    const { service, auditKayitlari } = sahteOrtam();
    const id = service.yeniSatirId();

    await service.sifrele(FIRMA_A, alan(id), "ilk"); // soğuk cache → oku + üret
    const ilkAuditSayisi = auditKayitlari.length;

    // Sıcak yol: 20 çözme/şifreleme daha — hiçbiri DB'ye gitmemeli.
    for (let i = 0; i < 20; i++) {
      await service.sifrele(FIRMA_A, alan(id), `deger-${i}`);
    }

    expect(auditKayitlari.length).toBe(ilkAuditSayisi);
    // "audit_log'u patlatır" endişesinin neden geçersiz olduğunun kanıtı:
    // fetch firma başına bir kez olur, coz() DB'ye hiç gitmez.
    expect(auditKayitlari).toContain("core.tenant_dek.oku");
    expect(auditKayitlari).toContain("core.tenant_dek.olustur");
  });

  it("6b. her firma kendi DEK'ini alır (tek satır paylaşılmaz)", async () => {
    const { service, tablo } = sahteOrtam();

    await service.tenantDekGarantiEt(FIRMA_A);
    await service.tenantDekGarantiEt(FIRMA_B);
    await service.tenantDekGarantiEt(FIRMA_A); // idempotent

    expect(tablo).toHaveLength(2);
    expect(tablo.map((s) => s.tenantId).sort()).toEqual([FIRMA_A, FIRMA_B].sort());
  });

  it("6c. platform kapsamı (tenantId=null) kendi DEK'ini alır", async () => {
    const { service, tablo } = sahteOrtam();
    const id = service.yeniSatirId();

    const sifreli = await service.sifrele(
      null,
      { tablo: "user", kolon: "totp_secret", satirId: id },
      "JBSWY3DPEHPK3PXP",
    );

    expect(
      await service.coz(null, { tablo: "user", kolon: "totp_secret", satirId: id }, sifreli),
    ).toBe("JBSWY3DPEHPK3PXP");
    expect(tablo).toHaveLength(1);
    expect(tablo[0]!.tenantId).toBeNull();
  });

  // -------------------------------------------------------------------------
  // Tehdit modelinin kendisi
  // -------------------------------------------------------------------------
  it("7a. DB'de saklanan değer düz metni İÇERMEZ", async () => {
    const { service } = sahteOrtam();
    const id = service.yeniSatirId();

    const sifreli = await service.sifrele(FIRMA_A, alan(id), "05321234567");

    expect(sifreli).not.toContain("05321234567");
    expect(sifreli).toMatch(/^v1:[0-9a-f]+:[0-9a-f]+:[0-9a-f]+$/);
  });

  it("7b. DEK, DB'de düz DEĞİL — KEK ile sarılı durur", async () => {
    const { service, tablo } = sahteOrtam();
    await service.tenantDekGarantiEt(FIRMA_A);

    expect(tablo[0]!.dekSifreli).toMatch(/^v1:[0-9a-f]+:[0-9a-f]+:[0-9a-f]+$/);
    expect(tablo[0]!.kekVersiyon).toBe(1);
  });

  it("7c. TEHDİT MODELİ: DB'nin tamamına sahip olan biri YANLIŞ KEK ile PII'yi çözemez", async () => {
    // Firma A, KEK_A ile şifreliyor.
    const ortam = sahteOrtam({ KODBOX_KEK_V1: KEK_A });
    const id = ortam.service.yeniSatirId();
    const sifreli = await ortam.service.sifrele(FIRMA_A, alan(id), "05321234567");

    // Saldırgan tüm DB'yi (tenant_dek dahil) ele geçirdi ama KEK env'de kaldı;
    // elindeki başka bir anahtarla açmaya çalışıyor.
    const saldirgan = sahteOrtam({ KODBOX_KEK_V1: KEK_B });
    saldirgan.tablo.push(...ortam.tablo); // çalınmış tenant_dek satırları

    await expect(saldirgan.service.coz(FIRMA_A, alan(id), sifreli)).rejects.toThrow(
      /DEK açılamadı/,
    );
  });

  it("7d. eski KEK sürümü env'den silinirse o DEK'ler açılamaz (rotasyon uyarısı)", async () => {
    const ortam = sahteOrtam({ KODBOX_KEK_V1: KEK_A });
    await ortam.service.tenantDekGarantiEt(FIRMA_A);

    // v1 ile sarılı DEK var ama env'de yalnız v2 kaldı → erken silme senaryosu.
    const sonraki = sahteOrtam({ KODBOX_KEK_V2: KEK_B });
    sonraki.tablo.push(...ortam.tablo);

    await expect(sonraki.service.tenantDekGarantiEt(FIRMA_A)).rejects.toThrow(
      /KEK sürüm 1 yüklü değil/,
    );
  });
});
