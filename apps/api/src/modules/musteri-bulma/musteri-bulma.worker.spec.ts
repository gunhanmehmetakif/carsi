/**
 * Worker tarama döngüsü — durdurma kuralı, bölge filtresi, kota freni.
 *
 * Bu döngü paranın harcandığı yer: her sayfa ücretli bir SerpAPI isteği. Yanlış
 * durdurma kuralı ya lead kaçırır (erken durur) ya da kotayı yakar (geç durur).
 * Kural: "tamamı bölge dışı olan ilk sayfa" — TEK eşleşme bile taramayı sürdürür.
 */
import { MusteriBulmaWorker } from "./musteri-bulma.worker";
import { serpApiTekSayfa, SAYFA_BASI_SONUC } from "./musteri-bulma.serpapi";
import type { AramaJob } from "./queue";
import type { SerpApiPlace } from "./musteri-bulma.serpapi";

jest.mock("./musteri-bulma.serpapi", () => ({
  ...jest.requireActual("./musteri-bulma.serpapi"),
  serpApiTekSayfa: jest.fn(),
}));

const serpApiMock = serpApiTekSayfa as jest.MockedFunction<typeof serpApiTekSayfa>;

// ── Yardımcılar ───────────────────────────────────────────────────────────────

function lead(isim: string, ilce: string, il: string): SerpApiPlace {
  return {
    isim,
    telefon: null,
    adres: `Bir Mah, Bir Cd. No:1, 10200 ${ilce}/${il}`,
    website: null,
    rating: null,
    yorumSayisi: null,
    gps: `${isim}-gps`,
    tip: null,
  };
}

/**
 * Her sayfaya benzersiz bir SerpAPI arama id'si verir → varsayılan davranış "taze
 * arama, faturalandı". Cache isabeti, AYNI id'yi ikinci kez döndürerek kurulur
 * (gerçek API'de olan tam olarak budur).
 */
let idSayaci = 0;
const yeniSerpId = () => `serpapi-arama-${++idSayaci}`;

/** `sonuclar`'ı SAYFA_BASI_SONUC'a göre hasNext'i doğru olan bir sayfaya sarar. */
function sayfa(sonuclar: SerpApiPlace[], hasNext = true, serpApiAramaId = yeniSerpId()) {
  return {
    sonuclar,
    hasNext: hasNext && sonuclar.length >= SAYFA_BASI_SONUC,
    serpApiAramaId,
  };
}

/** Dolu sayfa (hasNext=true) üretir: n tane Bandırma + m tane Bursa sonucu. */
function doluSayfa(icerde: number, disarda: number, etiket: string, serpApiAramaId = yeniSerpId()) {
  const sonuclar = [
    ...Array.from({ length: icerde }, (_, i) => lead(`${etiket}-ic-${i}`, "Bandırma", "Balıkesir")),
    ...Array.from({ length: disarda }, (_, i) => lead(`${etiket}-dis-${i}`, "Nilüfer", "Bursa")),
  ];
  return { sonuclar, hasNext: sonuclar.length >= SAYFA_BASI_SONUC, serpApiAramaId };
}

/** n tane, hepsi belirtilen ilçeden olan dolu sayfa. */
function ilceSayfasi(n: number, ilce: string, etiket: string) {
  const sonuclar = Array.from({ length: n }, (_, i) => lead(`${etiket}-${i}`, ilce, "Balıkesir"));
  return { sonuclar, hasNext: sonuclar.length >= SAYFA_BASI_SONUC, serpApiAramaId: yeniSerpId() };
}

/**
 * Gerçek Redis `SET key v EX ttl NX` semantiği: anahtar varsa null döner (yazmaz),
 * yoksa yazıp "OK" döner. Worker'ın cache tespiti tam da bu sözleşmeye dayanır.
 */
function sahteRedis() {
  const kayit = new Set<string>();
  return {
    set: jest.fn(async (key: string, _v: string, _exFlag: string, _ttl: number, nx?: string) => {
      if (nx === "NX" && kayit.has(key)) return null;
      kayit.add(key);
      return "OK";
    }),
  };
}

function workerKur(opts: { kotaLimit?: number | null; kullanim?: number; redis?: unknown } = {}) {
  let kullanim = opts.kullanim ?? 0;
  const kota = {
    kotaKontrol: jest.fn(async () => ({
      limit: opts.kotaLimit === undefined ? null : opts.kotaLimit,
      kullanim,
    })),
  };
  const audit = {
    // Her FATURALANAN sayfa charge yazar → kota sayacı gerçekte olduğu gibi artar.
    log: jest.fn(async () => {
      kullanim++;
    }),
  };
  const worker = new MusteriBulmaWorker(
    {} as never,
    audit as never,
    { emitToTenant: jest.fn() } as never,
    kota as never,
  );
  // onModuleInit test'te çalışmaz → cache tespitinin dayandığı bağlantı elle verilir.
  (worker as unknown as { connection: unknown }).connection = opts.redis ?? sahteRedis();
  return { worker, kota, audit, sayac: () => kullanim };
}

function job(over: Partial<AramaJob> = {}): AramaJob {
  return {
    aramaId: "a1",
    tenantId: "t1",
    userId: "u1",
    sektor: "diş hekimi",
    hedefIl: "Balıkesir",
    hedefIlce: "Bandırma",
    noktalar: [{ ilce: "Bandırma", lat: 40.35, lng: 27.97 }],
    zoom: 12,
    ...over,
  };
}

/** private `tara`'yı test eder — döngü mantığı buranın tek sorumluluğu. */
function tara(worker: MusteriBulmaWorker, data: AramaJob) {
  return (
    worker as unknown as {
      tara(d: AramaJob): Promise<{
        leadler: SerpApiPlace[];
        elenen: number;
        istek: number;
        kotaDoldu: boolean;
      }>;
    }
  ).tara(data);
}

beforeEach(() => serpApiMock.mockReset());

// ── Durdurma kuralı ───────────────────────────────────────────────────────────

describe("tarama — durdurma kuralı taranan İLÇEYE bakar", () => {
  it("il geneli aramada, komşu ilçe sonuçları taramayı UZATMAZ", async () => {
    // Bandırma noktası taranırken sayfa tamamen Erdek'ten geliyor. İl seviyesine
    // baksaydık "eşleşti" sayıp devam eder, kotayı yerdik. Bandırma bitti → dur,
    // sonraki noktaya (Erdek) geç.
    serpApiMock
      .mockResolvedValueOnce(ilceSayfasi(20, "Bandırma", "n1s0")) // Bandırma dolu
      .mockResolvedValueOnce(ilceSayfasi(20, "Erdek", "n1s1")) // hepsi Erdek → Bandırma bitti
      .mockResolvedValueOnce(ilceSayfasi(3, "Erdek", "n2s0")); // Erdek noktası

    const { worker } = workerKur();
    const sonuc = await tara(
      worker,
      job({
        hedefIlce: null,
        noktalar: [
          { ilce: "Bandırma", lat: 1, lng: 1 },
          { ilce: "Erdek", lat: 2, lng: 2 },
        ],
      }),
    );

    // Bandırma noktası 2 istekte bitti (3., 4. sayfaya gitmedi) → 3 istek toplam
    expect(serpApiMock).toHaveBeenCalledTimes(3);
    // Erdek sonuçları il geneli aramada SAKLANIR (elenmiş değil), tekilleştirilmiş
    expect(sonuc.leadler).toHaveLength(43);
    expect(sonuc.elenen).toBe(0);
  });

  it("ilçe hedefli aramada komşu ilçe hem durdurur hem elenir", async () => {
    serpApiMock
      .mockResolvedValueOnce(ilceSayfasi(20, "Bandırma", "s0"))
      .mockResolvedValueOnce(ilceSayfasi(20, "Erdek", "s1")); // Bandırma bitti → dur

    const { worker } = workerKur();
    const sonuc = await tara(worker, job()); // hedefIlce: "Bandırma"

    expect(serpApiMock).toHaveBeenCalledTimes(2);
    expect(sonuc.leadler).toHaveLength(20); // yalnız Bandırma
    expect(sonuc.elenen).toBe(20); // Erdek'liler elendi
  });

  it("tamamı bölge dışı olan ilk sayfada durur", async () => {
    serpApiMock
      .mockResolvedValueOnce(doluSayfa(20, 0, "s1"))
      .mockResolvedValueOnce(doluSayfa(20, 0, "s2"))
      .mockResolvedValueOnce(doluSayfa(0, 20, "s3")); // hiç eşleşme → dur

    const { worker } = workerKur();
    const sonuc = await tara(worker, job());

    expect(serpApiMock).toHaveBeenCalledTimes(3);
    expect(sonuc.leadler).toHaveLength(40);
    expect(sonuc.elenen).toBe(20);
  });

  it("sayfada TEK eşleşme varsa taramayı sürdürür — asıl senaryo", async () => {
    // Gerçek veriden: 104-108 Bursa/İstanbul iken 109 ve 113 yine Bandırma'ydı.
    // "İlk bölge dışı sonuçta dur" deseydik bu sayfadaki 2 lead'i kaçırırdık.
    serpApiMock
      .mockResolvedValueOnce(doluSayfa(20, 0, "s1"))
      .mockResolvedValueOnce(doluSayfa(2, 18, "s2")) // karışık → DEVAM
      .mockResolvedValueOnce(doluSayfa(0, 20, "s3")); // tamamı dışarı → dur

    const { worker } = workerKur();
    const sonuc = await tara(worker, job());

    expect(serpApiMock).toHaveBeenCalledTimes(3);
    expect(sonuc.leadler).toHaveLength(22);
  });

  it("sayfa dolu dönmediyse (hasNext yok) durur", async () => {
    serpApiMock.mockResolvedValueOnce(sayfa([lead("tek", "Bandırma", "Balıkesir")], false));

    const { worker } = workerKur();
    const sonuc = await tara(worker, job());

    expect(serpApiMock).toHaveBeenCalledTimes(1);
    expect(sonuc.leadler).toHaveLength(1);
  });

  it("sayfa baştan sona TEKRAR kayıtsa yine devam eder (tekilleştirme durdurmaz)", async () => {
    const ayniSayfa = doluSayfa(20, 0, "ayni");
    serpApiMock
      .mockResolvedValueOnce(ayniSayfa)
      .mockResolvedValueOnce(ayniSayfa) // hepsi tekrar ama bölge-içi → DEVAM
      .mockResolvedValueOnce(doluSayfa(0, 20, "son"));

    const { worker } = workerKur();
    const sonuc = await tara(worker, job());

    expect(serpApiMock).toHaveBeenCalledTimes(3);
    expect(sonuc.leadler).toHaveLength(20); // tekilleştirildi
  });
});

// ── Bölge filtresi ────────────────────────────────────────────────────────────

describe("tarama — bölge filtresi", () => {
  it("bölge dışı ve adressiz kayıtlar leadlere girmez", async () => {
    const adressiz: SerpApiPlace = { ...lead("adressiz", "X", "Y"), adres: null };
    serpApiMock.mockResolvedValueOnce(
      sayfa([lead("dogru", "Bandırma", "Balıkesir"), lead("yanlis", "Nilüfer", "Bursa"), adressiz], false),
    );

    const { worker } = workerKur();
    const sonuc = await tara(worker, job());

    expect(sonuc.leadler.map((l) => l.isim)).toEqual(["dogru"]);
    expect(sonuc.elenen).toBe(2);
  });

  it("il geneli aramada Google'ın tabloda karşılığı olmayan ilçe adı KAYBOLMAZ", async () => {
    // Konum tablosunda Balıkesir'in merkez ilçeleri "Altıeylül"/"Karesi" iken Google
    // adreste "Balıkesir Merkez" yazar (gerçek kayıt: Dr. Sine Erdem). Saklama ilçe
    // bazında olsaydı bu lead taranan HER ilçede elenir, merkez Balıkesir tümden
    // kaybolurdu — saklama il seviyesinde olduğu için kurtulur.
    serpApiMock.mockResolvedValueOnce(
      sayfa(
        [lead("altieylullu", "Altıeylül", "Balıkesir"), lead("merkezli", "Balıkesir Merkez", "Balıkesir")],
        false,
      ),
    );

    const { worker } = workerKur();
    const sonuc = await tara(
      worker,
      job({ hedefIlce: null, noktalar: [{ ilce: "Altıeylül", lat: 1, lng: 1 }] }),
    );

    expect(sonuc.leadler.map((l) => l.isim)).toEqual(["altieylullu", "merkezli"]);
    expect(sonuc.elenen).toBe(0);
  });

  it("il geneli aramada ilin her ilçesi kabul edilir", async () => {
    serpApiMock.mockResolvedValueOnce(
      sayfa(
        [
          lead("bandirma", "Bandırma", "Balıkesir"),
          lead("erdek", "Erdek", "Balıkesir"),
          lead("bursa", "Nilüfer", "Bursa"),
        ],
        false,
      ),
    );

    const { worker } = workerKur();
    const sonuc = await tara(worker, job({ hedefIlce: null }));

    expect(sonuc.leadler.map((l) => l.isim)).toEqual(["bandirma", "erdek"]);
    expect(sonuc.elenen).toBe(1);
  });
});

// ── Çok noktalı (il geneli) tarama ────────────────────────────────────────────

describe("tarama — il geneli fan-out", () => {
  it("her tarama noktasını kendi koordinatından tarar ve sonuçları tekilleştirir", async () => {
    serpApiMock
      .mockResolvedValueOnce(sayfa([lead("ortak", "Bandırma", "Balıkesir")], false)) // nokta 1
      .mockResolvedValueOnce(
        sayfa([lead("ortak", "Bandırma", "Balıkesir"), lead("erdekli", "Erdek", "Balıkesir")], false),
      ); // nokta 2 — "ortak" tekrar

    const { worker } = workerKur();
    const sonuc = await tara(
      worker,
      job({
        hedefIlce: null,
        noktalar: [
          { ilce: "Bandırma", lat: 40.35, lng: 27.97 },
          { ilce: "Erdek", lat: 40.4, lng: 27.79 },
        ],
      }),
    );

    expect(serpApiMock).toHaveBeenCalledTimes(2);
    expect(serpApiMock.mock.calls[0][0]).toMatchObject({ lat: 40.35, lng: 27.97 });
    expect(serpApiMock.mock.calls[1][0]).toMatchObject({ lat: 40.4, lng: 27.79 });
    expect(sonuc.leadler.map((l) => l.isim)).toEqual(["ortak", "erdekli"]);
  });
});

// ── Kota ──────────────────────────────────────────────────────────────────────

describe("tarama — kota", () => {
  it("kota bitince tüm noktalar dahil durur ve KISMİ işaretlenir", async () => {
    // mockImplementation (mockResolvedValue DEĞİL): her çağrı YENİ bir SerpAPI arama
    // id'si almalı. Gerçekte her sayfanın `start`'ı farklıdır → ayrı arama → ayrı id →
    // ayrı fatura. Tek bir nesneyi tekrar döndürmek "hep aynı arama" demek olurdu ve
    // worker bunu doğru biçimde cache sayıp hiç charge etmezdi.
    serpApiMock.mockImplementation(async () => doluSayfa(20, 0, "sonsuz")); // kendi başına hiç durmaz

    const { worker } = workerKur({ kotaLimit: 3 });
    const sonuc = await tara(
      worker,
      job({
        hedefIlce: null,
        noktalar: [
          { ilce: "Bandırma", lat: 1, lng: 1 },
          { ilce: "Erdek", lat: 2, lng: 2 },
        ],
      }),
    );

    expect(serpApiMock).toHaveBeenCalledTimes(3); // limit kadar istek, fazlası değil
    expect(sonuc.kotaDoldu).toBe(true);
  });

  it("sınırsız kotada kota freni devreye girmez", async () => {
    serpApiMock
      .mockResolvedValueOnce(doluSayfa(20, 0, "s1"))
      .mockResolvedValueOnce(doluSayfa(0, 20, "s2"));

    const { worker } = workerKur({ kotaLimit: null });
    const sonuc = await tara(worker, job());

    expect(sonuc.kotaDoldu).toBe(false);
  });

  it("her TAZE sayfa bir kez charge edilir", async () => {
    serpApiMock
      .mockResolvedValueOnce(doluSayfa(20, 0, "s1"))
      .mockResolvedValueOnce(doluSayfa(0, 20, "s2"));

    const { worker, audit } = workerKur();
    const sonuc = await tara(worker, job());

    expect(audit.log).toHaveBeenCalledTimes(2);
    expect(sonuc.istek).toBe(2);
  });

  // SerpAPI aynı aramayı ~1 saat cache'ler ve cache'ten döneni FATURALAMAZ (gerçek
  // hesapla ölçüldü). Cache isabeti, yanıtın ORİJİNAL aramanın id'sini taşımasıyla
  // belli olur. Charge etseydik müşteri bize maliyeti olmayan çağrı için ödemiş olurdu.
  it("aynı arama TEKRAR çalıştırılınca cache'li sayfalar CHARGE EDİLMEZ", async () => {
    const s1 = doluSayfa(20, 0, "s1");
    const s2 = doluSayfa(0, 20, "s2");
    const redis = sahteRedis(); // iki arama arasında paylaşılır (gerçek Redis gibi)

    // 1. arama — iki sayfa da taze
    serpApiMock.mockResolvedValueOnce(s1).mockResolvedValueOnce(s2);
    const ilk = workerKur({ redis });
    const a = await tara(ilk.worker, job());
    expect(a.istek).toBe(2);
    expect(ilk.audit.log).toHaveBeenCalledTimes(2);

    // 2. arama — SerpAPI AYNI id'leri döndürür (cache), hiçbiri faturalanmaz
    serpApiMock.mockReset();
    serpApiMock.mockResolvedValueOnce(s1).mockResolvedValueOnce(s2);
    const ikinci = workerKur({ redis });
    const b = await tara(ikinci.worker, job());

    expect(ikinci.audit.log).not.toHaveBeenCalled();
    expect(b.istek).toBe(0);
    expect(b.leadler).toHaveLength(20); // sonuçlar yine gelir — yalnız ücret yok
  });

  it("cache tespiti çökerse sayfa charge EDİLİR (fail-safe)", async () => {
    serpApiMock.mockResolvedValueOnce(doluSayfa(20, 0, "s1")).mockResolvedValueOnce(doluSayfa(0, 20, "s2"));

    const patlayanRedis = { set: jest.fn(async () => { throw new Error("Redis down"); }) };
    const { worker, audit } = workerKur({ redis: patlayanRedis });
    const sonuc = await tara(worker, job());

    expect(audit.log).toHaveBeenCalledTimes(2);
    expect(sonuc.istek).toBe(2);
  });
});

// ── Hata ──────────────────────────────────────────────────────────────────────

describe("tarama — SerpAPI hatası", () => {
  it("ilk sayfa hiç başarılı olmadıysa fırlatır (charge yok → arama hata)", async () => {
    serpApiMock.mockRejectedValueOnce(new Error("SerpAPI HTTP 500"));

    const { worker, audit } = workerKur();
    await expect(tara(worker, job())).rejects.toThrow("SerpAPI HTTP 500");
    expect(audit.log).not.toHaveBeenCalled();
  });

  it("sonraki sayfa hatası elde olanı korur, sonraki noktaya geçer", async () => {
    serpApiMock
      .mockResolvedValueOnce(doluSayfa(20, 0, "nokta1")) // nokta 1 sayfa 0 — OK
      .mockRejectedValueOnce(new Error("SerpAPI HTTP 500")) // nokta 1 sayfa 1 — patlar
      .mockResolvedValueOnce(sayfa([lead("nokta2-lead", "Erdek", "Balıkesir")], false)); // nokta 2

    const { worker } = workerKur();
    const sonuc = await tara(
      worker,
      job({
        hedefIlce: null,
        noktalar: [
          { ilce: "Bandırma", lat: 1, lng: 1 },
          { ilce: "Erdek", lat: 2, lng: 2 },
        ],
      }),
    );

    expect(sonuc.leadler).toHaveLength(21);
    expect(sonuc.leadler.at(-1)!.isim).toBe("nokta2-lead");
  });
});
