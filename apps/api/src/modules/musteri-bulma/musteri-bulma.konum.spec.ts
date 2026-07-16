/**
 * Bölge filtresi — SerpAPI adreslerinden il/ilçe çıkarımı ve hedef eşleştirmesi.
 *
 * Buradaki adreslerin TAMAMI uydurma değil: gerçek bir "Bandırma/Balıkesir"
 * aramasının 120 sonuçluk çıktısından alınmıştır. Filtre yanlış çalışırsa
 * kullanıcı Bandırma araması için Bursa/İstanbul lead'i görür (modülün asıl
 * şikâyeti buydu) ya da tersi — geçerli lead'ler sessizce silinir. İkisi de
 * sessiz hatadır, o yüzden kalıplar burada kilitlenir.
 */
import { adresKonumCikar, bolgeEslesiyorMu, konumNormalize, leadAnahtari } from "./musteri-bulma.konum";

describe("konumNormalize", () => {
  it("Türkçe i/ı ayrımını kapatır", () => {
    expect(konumNormalize("Balıkesir")).toBe("balikesir");
    expect(konumNormalize("BALIKESİR")).toBe("balikesir");
    expect(konumNormalize("İstanbul")).toBe("istanbul");
  });

  it("aksanları düşürür", () => {
    expect(konumNormalize("Nilüfer")).toBe("nilufer");
    expect(konumNormalize("Gönen")).toBe("gonen");
    expect(konumNormalize("Bigadiç")).toBe("bigadic");
  });

  it("birleşik noktalı 'i' (i + U+0307) ile normal 'i'yi aynı sayar", () => {
    // Google Maps adreslerinde gerçekten bu biçimde geliyor: "Ni̇lüfer", "Osmangazi̇"
    const birlesik = "Ni̇lüfer";
    expect(birlesik).not.toBe("Nilüfer"); // ham string'ler FARKLI
    expect(konumNormalize(birlesik)).toBe(konumNormalize("Nilüfer")); // normalize AYNI
  });
});

describe("adresKonumCikar", () => {
  it("posta kodlu standart adresten ilçe/il çıkarır", () => {
    expect(adresKonumCikar("İhsaniye, Hal Cd. No:12, 10200 Bandırma/Balıkesir")).toEqual({
      ilce: "Bandırma",
      il: "Balıkesir",
    });
  });

  it("posta kodu olmayan kısa adresi çözer", () => {
    expect(adresKonumCikar("Bandırma/Balıkesir")).toEqual({ ilce: "Bandırma", il: "Balıkesir" });
  });

  it("üç parçalı bozuk adreste SONDAN ikinciyi ilçe alır", () => {
    // Gerçek kayıt (T.C. Sağlık Bakanlığı): il adı araya bir kez fazladan girmiş
    expect(adresKonumCikar("Sunullah, Ordu Cd. No:2, 10200 Balıkesir/Bandırma/Balıkesir")).toEqual({
      ilce: "Bandırma",
      il: "Balıkesir",
    });
  });

  it("virgül bolluğu olan uzun adresi çözer", () => {
    expect(
      adresKonumCikar(
        "Kiptaş Merkezevler Sitesi, Merkezefendi Mahallesi, Mevlana Caddesi, No:94, Çarşı Dükkanları No:65, 34015 Zeytinburnu/İstanbul",
      ),
    ).toEqual({ ilce: "Zeytinburnu", il: "İstanbul" });
  });

  it("adres yoksa veya kalıba uymuyorsa null döner", () => {
    expect(adresKonumCikar(null)).toBeNull();
    expect(adresKonumCikar("")).toBeNull();
    expect(adresKonumCikar("Paşakonak Mahallesi")).toBeNull(); // "/" yok
  });
});

describe("bolgeEslesiyorMu — ilçe hedefli arama (Bandırma/Balıkesir)", () => {
  const hedef = { il: "Balıkesir", ilce: "Bandırma" };

  it("hedef ilçedeki lead'i kabul eder", () => {
    expect(bolgeEslesiyorMu("İhsaniye, Hal Cd. No:12, 10200 Bandırma/Balıkesir", hedef)).toBe(true);
  });

  it("aynı ildeki BAŞKA ilçeyi reddeder", () => {
    expect(bolgeEslesiyorMu("Yalı, Okul Cd. No:18, 10500 Erdek/Balıkesir", hedef)).toBe(false);
    expect(
      bolgeEslesiyorMu("Haydar Çavuş, Cumhuriyet Myd. No:4 D:1, 10020 Balıkesir Merkez/Balıkesir", hedef),
    ).toBe(false);
  });

  it("başka ildeki lead'i reddeder — modülün asıl şikâyeti", () => {
    expect(bolgeEslesiyorMu("Ahmet Yesevi, Piknik Cd. 48D D:a, 16140 Ni̇lüfer/Bursa", hedef)).toBe(false);
    expect(bolgeEslesiyorMu("Ali Kuşçu, Fevzipaşa Cd. No:44 Kat:2, 34083 Fatih/İstanbul", hedef)).toBe(false);
    expect(bolgeEslesiyorMu("Tere, Şht. Ömer Faydalı Cd. No:185, 77200 Yalova Merkez/Yalova", hedef)).toBe(false);
  });

  it("adresi doğrulanamayan lead'i reddeder (fail-closed)", () => {
    expect(bolgeEslesiyorMu(null, hedef)).toBe(false);
    expect(bolgeEslesiyorMu("Paşakonak Mahallesi", hedef)).toBe(false);
  });
});

describe("bolgeEslesiyorMu — il geneli arama (ilce: null)", () => {
  const hedef = { il: "Balıkesir", ilce: null };

  it("ilin HERHANGİ bir ilçesini kabul eder", () => {
    expect(bolgeEslesiyorMu("İhsaniye, Hal Cd. No:12, 10200 Bandırma/Balıkesir", hedef)).toBe(true);
    expect(bolgeEslesiyorMu("Yalı, Okul Cd. No:18, 10500 Erdek/Balıkesir", hedef)).toBe(true);
    expect(bolgeEslesiyorMu("Haydar Çavuş, Cumhuriyet Myd., 10020 Balıkesir Merkez/Balıkesir", hedef)).toBe(true);
  });

  it("başka ili yine reddeder", () => {
    expect(bolgeEslesiyorMu("Davutkadı, 2. İnan Sk. No:2, 16340 Yıldırım/Bursa", hedef)).toBe(false);
  });
});

describe("bolgeEslesiyorMu — 'Merkez' adlandırma farkı", () => {
  it("Google'ın '<İl> Merkez'i ile tablodaki 'Merkez'i eşler", () => {
    expect(
      bolgeEslesiyorMu("Tere, Şht. Ömer Faydalı Cd. No:185, 77200 Yalova Merkez/Yalova", {
        il: "Yalova",
        ilce: "Merkez",
      }),
    ).toBe(true);
  });
});

describe("leadAnahtari — sayfalar arası tekrar", () => {
  it("aynı işletmenin iki kopyası aynı anahtarı üretir", () => {
    // Gerçek veri: "NEV Bandırma Tıp Merkezi" 28. ve 42. sırada birebir tekrar etti
    const a = { isim: "NEV Bandırma Tıp Merkezi", adres: "600 Evler, Atatürk Cd. No:8, 10200 Bandırma/Balıkesir", gps: "40.35,27.97" };
    const b = { ...a };
    expect(leadAnahtari(a)).toBe(leadAnahtari(b));
  });

  it("farklı işletmeleri ayırır", () => {
    const a = { isim: "Bluedent", adres: "Paşakonak, 10200 Bandırma/Balıkesir", gps: null };
    const b = { isim: "Bluedent - Dr. Mehmet Bayraktar", adres: "Paşakonak, 10200 Bandırma/Balıkesir", gps: null };
    expect(leadAnahtari(a)).not.toBe(leadAnahtari(b));
  });
});
