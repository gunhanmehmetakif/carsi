/**
 * MusteriBulmaWorker — BullMQ worker (mail.processor.ts deseni: onModuleInit/
 * OnModuleDestroy, IORedis, failed handler).
 *
 * RLS notu: worker ayrı bir process bağlamında çalışır (AuthContextMiddleware
 * AsyncLocalStorage'ı burada YOK) → tüm DB yazımları job payload'daki tenantId ile
 * `prisma.forTenant(tenantId)` kullanır (forCurrentTenant() burada patlar).
 *
 * ── Tarama modeli ──────────────────────────────────────────────────────────
 * Job bir veya daha çok TARAMA NOKTASI taşır (ilçe hedefliyse 1, il geneliyse ilin
 * tüm ilçeleri). Her nokta kendi koordinatından sayfa sayfa taranır. İl geneli
 * aramada il merkezinden tek arama yapılmaz — SerpAPI `ll` zoom'u sert bir yarıçap
 * değil, yalnız bir odak ipucudur; Google merkeze yakın sonucu döndürüp uzağı atlar
 * (Balıkesir merkezinden arayınca 100 km kuzeydeki Bandırma kaçar).
 *
 * ── Bir noktanın taraması ne zaman durur ───────────────────────────────────
 *   1. Sayfada TARANAN İLÇEDEN tek sonuç bile çıkmadıysa → o ilçede sonuç bitti.
 *      Google sonuçları mesafeye göre sıralar, sona doğru önce komşu ilçelere,
 *      sonra başka illere kayar. Kayma temiz değildir (gerçek veride 104-108.
 *      sırada Bursa/İstanbul varken 109 ve 113 yine Bandırma'ydı) — bu yüzden kural
 *      "ilk ilçe dışı sonuç" değil, "tamamı ilçe dışı olan ilk sayfa"dır; tek
 *      eşleşme bile taramayı sürdürür.
 *      Bu sayaç İL seviyesine bakamaz: Bandırma taranırken komşu Erdek sonuçları
 *      sayfayı sürekli "eşleşti" gösterir, tarama bitmez ve kotayı yer.
 *   2. Sayfa dolu dönmediyse (hasNext yok) → kaynak tükendi.
 *   3. Kota bitti → arama KISMİ tamamlanır (hata değil).
 *   4. MAX_SAYFA_NOKTA_BASI emniyet freni — pratikte devreye girmez.
 *
 * ── Kota ───────────────────────────────────────────────────────────────────
 * Kota birimi bir arama değil, bir SerpAPI İSTEĞİdir (sayfa çağrısı) — SerpAPI böyle
 * ücretlendirir. HER sayfa çağrısından ÖNCE kalan kota kontrol edilir; biterse döngü
 * (tüm noktalar dahil) kırılır. Her BAŞARILI sayfadan SONRA ISTEK_ACTION audit'e
 * yazılır (charge) — silme kotayı geri VERMEZ; ilk sayfa hiç başarılı olmadıysa
 * hiç charge edilmez (karar b).
 *
 * ── Bölge dışı sonuçlar ────────────────────────────────────────────────────
 * DB'ye hiç yazılmaz ve website kazıması (enrichment) YAPILMAZ — eleme, pahalı
 * enrichment adımından ÖNCE gelir. Adresi olmayan/okunamayan kayıt da elenir
 * (bölgede olduğu doğrulanamaz). Elenen sayısı kullanıcıya raporlanır.
 *
 * Website sınıflandırma: SerpAPI `website` alanı sosyal medya/pazaryeri linkiyse
 * (facebook/instagram/trendyol/...) o link ilgili `veri` alanına taşınır, `website`
 * boşaltılır ve o sayfa KAZINMAZ (login-duvarlı) — yalnız gerçek site enrichment'a
 * girer (musteri-bulma.serpapi.ts websiteSiniflandir).
 */
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Worker, ConnectionOptions } from "bullmq";
import IORedis, { Redis } from "ioredis";
import { PrismaService } from "../../core/prisma/prisma.service";
import { AuditService } from "../../common/audit.service";
import { RealtimeService } from "../../core/realtime/realtime.service";
import { KotaService } from "../../core/kota/kota.service";
import { MUSTERI_BULMA_QUEUE, type AramaJob } from "./queue";
import { MusteriBulmaEvents, type AramaDurumPayload } from "./events";
import {
  serpApiTekSayfa,
  websiteSiniflandir,
  MAX_SAYFA_NOKTA_BASI,
  SAYFA_BASI_SONUC,
  type SerpApiPlace,
} from "./musteri-bulma.serpapi";
import { bolgeEslesiyorMu, leadAnahtari, type HedefBolge } from "./musteri-bulma.konum";
import { websiteleriZenginlestir } from "./musteri-bulma.enrichment";
import { MODUL_ID, KOTA_KEY, ISTEK_ACTION } from "./musteri-bulma.service";

/** Sayfa döngüsünün ilerleme payı; kalan %40 enrichment + kayıt. */
const TARAMA_ILERLEME_PAYI = 60;

interface TaramaSonuc {
  /** Hedef bölgede olan, tekilleştirilmiş lead'ler. */
  leadler: SerpApiPlace[];
  /** Bölge dışı olduğu için elenen tekil kayıt sayısı. */
  elenen: number;
  kotaDoldu: boolean;
}

@Injectable()
export class MusteriBulmaWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MusteriBulmaWorker.name);
  private connection!: Redis;
  private worker!: Worker<AramaJob>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeService,
    private readonly kota: KotaService,
  ) {}

  onModuleInit(): void {
    this.connection = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6399", {
      maxRetriesPerRequest: null,
    });
    this.worker = new Worker<AramaJob>(MUSTERI_BULMA_QUEUE, (job) => this.handle(job.data), {
      connection: this.connection as unknown as ConnectionOptions,
    });
    this.worker.on("failed", (job, err) => {
      this.logger.error(`Arama işi başarısız: ${job?.data.aramaId} — ${err.message}`);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.connection?.quit();
  }

  private emit(tenantId: string, payload: AramaDurumPayload): void {
    this.realtime.emitToTenant(tenantId, MusteriBulmaEvents.ARAMA_DURUM, payload);
  }

  private async kotaKaldiMi(tenantId: string): Promise<boolean> {
    const { limit, kullanim } = await this.kota.kotaKontrol(tenantId, MODUL_ID, KOTA_KEY);
    return limit == null || kullanim < limit;
  }

  /**
   * Tüm tarama noktalarını gezer, bölge filtresini uygular, tekilleştirir.
   * İlk noktanın ilk sayfası hiç başarılı olmazsa fırlatır (charge yok → arama hata).
   *
   * İki AYRI hedef var, karıştırılmamalı:
   *
   *   • DURDURMA hedefi = taranan noktanın kendi ilçesi. Bandırma'yı tararken
   *     "bölge bitti" kararı yalnız Bandırma sonuçlarına bakar. İl seviyesine
   *     baksaydı komşu ilçe (Erdek) sonuçları sayfayı sürekli "eşleşti" gösterip
   *     taramayı bitirmez, kotayı yerdi.
   *
   *   • SAKLAMA hedefi = kullanıcının istediği kapsam. İlçe seçtiyse yalnız o ilçe
   *     (Erdek elenir). İl geneli seçtiyse il yeter: o ilçe zaten sırası gelince
   *     taranacak, erken bulunmuş olması zararsız — üstelik ilçe adı Google'da
   *     tabloyla uyuşmayan yerler bu sayede kurtulur (tabloda Balıkesir'in merkez
   *     ilçeleri "Altıeylül"/"Karesi" iken Google adreste "Balıkesir Merkez" yazar;
   *     ilçe bazında saklasaydık merkez Balıkesir tümden kaybolurdu).
   */
  private async tara(data: AramaJob): Promise<TaramaSonuc> {
    const saklamaHedefi: HedefBolge = { il: data.hedefIl, ilce: data.hedefIlce };
    const leadler: SerpApiPlace[] = [];
    const gorulen = new Set<string>();
    const elenenAnahtarlar = new Set<string>();
    let kotaDoldu = false;
    let hicSayfaBasarili = false;

    for (const [noktaIndex, nokta] of data.noktalar.entries()) {
      const durdurmaHedefi: HedefBolge = { il: data.hedefIl, ilce: nokta.ilce };

      for (let sayfa = 0; sayfa < MAX_SAYFA_NOKTA_BASI; sayfa++) {
        if (!(await this.kotaKaldiMi(data.tenantId))) {
          kotaDoldu = true;
          break;
        }

        let sayfaSonuc;
        try {
          sayfaSonuc = await serpApiTekSayfa({
            sektor: data.sektor,
            lat: nokta.lat,
            lng: nokta.lng,
            zoom: data.zoom,
            start: sayfa * SAYFA_BASI_SONUC,
          });
        } catch (err) {
          const mesaj = err instanceof Error ? err.message : "SerpAPI hatası";
          if (!hicSayfaBasarili) throw new Error(mesaj); // hiç charge yok → arama hata
          this.logger.warn(`Sayfa atlandı (${nokta.ilce}, sayfa ${sayfa}): ${mesaj}`);
          break; // bu noktayı bırak, sonraki noktaya geç
        }

        // CHARGE — sayfa başarıyla döndü (0 sonuç dönse bile ücretli istek yapıldı)
        hicSayfaBasarili = true;
        await this.audit.log({
          action: ISTEK_ACTION,
          resourceType: "musteri_bulma_arama",
          resourceId: data.aramaId,
          actorUserId: data.userId,
          tenantId: data.tenantId,
          ip: null,
        });

        // Durdurma sayacı TEKİLLEŞTİRMEDEN ÖNCEKİ ham eşleşmeye bakar: sayfa baştan
        // sona zaten görülmüş kayıtlardan oluşuyorsa bu "bölge bitti" demek değildir.
        let sayfadaNoktaIlcesinden = 0;
        for (const sonuc of sayfaSonuc.sonuclar) {
          if (bolgeEslesiyorMu(sonuc.adres, durdurmaHedefi)) sayfadaNoktaIlcesinden++;

          const anahtar = leadAnahtari(sonuc);
          if (bolgeEslesiyorMu(sonuc.adres, saklamaHedefi)) {
            if (!gorulen.has(anahtar)) {
              gorulen.add(anahtar);
              leadler.push(sonuc);
            }
          } else {
            elenenAnahtarlar.add(anahtar);
          }
        }

        this.emit(data.tenantId, {
          aramaId: data.aramaId,
          durum: "calisiyor",
          ilerleme: Math.round(((noktaIndex + 1) / data.noktalar.length) * TARAMA_ILERLEME_PAYI),
          sonucSayisi: leadler.length,
        });

        if (sayfadaNoktaIlcesinden === 0) break; // bu ilçede sonuç bitti
        if (!sayfaSonuc.hasNext) break; // kaynak tükendi
      }

      if (kotaDoldu) break;
    }

    return { leadler, elenen: elenenAnahtarlar.size, kotaDoldu };
  }

  private async handle(data: AramaJob): Promise<void> {
    const client = this.prisma.forTenant(data.tenantId);

    await client.musteriBulmaArama.update({
      where: { id: data.aramaId },
      data: { durum: "calisiyor", updatedAt: new Date() },
    });
    this.emit(data.tenantId, { aramaId: data.aramaId, durum: "calisiyor", ilerleme: 0 });

    // ---------------------------------------------------------------------
    // 1) Tarama — bölge dışı sonuçlar buradan hiç çıkmaz
    // ---------------------------------------------------------------------
    let tarama: TaramaSonuc;
    try {
      tarama = await this.tara(data);
    } catch (err) {
      const hataMesaji = err instanceof Error ? err.message : "SerpAPI hatası";
      await client.musteriBulmaArama.update({
        where: { id: data.aramaId },
        data: { durum: "hata", hataMesaji, updatedAt: new Date() },
      });
      this.emit(data.tenantId, { aramaId: data.aramaId, durum: "hata", hataMesaji });
      this.logger.warn(`Arama SerpAPI çağrısı başarısız (charge yok): ${data.aramaId} — ${hataMesaji}`);
      return;
    }

    // ---------------------------------------------------------------------
    // 2) Website sınıflandırma + zenginleştirme + kayıt
    //    Buradan sonraki hata charge'ı GERİ ALMAZ (SerpAPI çağrıları zaten yapıldı).
    // ---------------------------------------------------------------------
    try {
      const siniflandirmalar = tarama.leadler.map((s) => websiteSiniflandir(s.website));
      const gercekSiteler = siniflandirmalar.map((s) => s.gercekSite);
      const zenginlestirmeler = await websiteleriZenginlestir(gercekSiteler);
      this.emit(data.tenantId, { aramaId: data.aramaId, durum: "calisiyor", ilerleme: 90 });

      if (tarama.leadler.length > 0) {
        await client.musteriBulmaSonuc.createMany({
          data: tarama.leadler.map((s, i) => {
            const sinif = siniflandirmalar[i];
            const veri: Record<string, unknown> = { ...(zenginlestirmeler.get(i) ?? {}) };
            if (sinif.tur === "sosyal" && sinif.sosyalAlan) {
              veri[sinif.sosyalAlan.key] = sinif.sosyalAlan.value;
            }
            return {
              tenantId: data.tenantId,
              aramaId: data.aramaId,
              isim: s.isim,
              telefon: s.telefon,
              adres: s.adres,
              website: sinif.gercekSite,
              rating: s.rating,
              yorumSayisi: s.yorumSayisi,
              gps: s.gps,
              veri,
            };
          }),
        });
      }

      const kotaNotu = tarama.kotaDoldu
        ? "Aylık SerpAPI istek kotası doldu; sonuçlar kısmi olabilir."
        : null;

      await client.musteriBulmaArama.update({
        where: { id: data.aramaId },
        data: {
          durum: "tamamlandi",
          sonucSayisi: tarama.leadler.length,
          elenenSayisi: tarama.elenen,
          hataMesaji: kotaNotu,
          updatedAt: new Date(),
        },
      });
      this.emit(data.tenantId, {
        aramaId: data.aramaId,
        durum: "tamamlandi",
        sonucSayisi: tarama.leadler.length,
        elenenSayisi: tarama.elenen,
        hataMesaji: kotaNotu ?? undefined,
      });
      this.logger.log(
        `Arama tamamlandı: ${data.aramaId} (${tarama.leadler.length} lead, ${tarama.elenen} bölge dışı elendi${tarama.kotaDoldu ? ", kota doldu" : ""})`,
      );
    } catch (err) {
      const hataMesaji = err instanceof Error ? err.message : "Sonuç kaydetme hatası";
      await client.musteriBulmaArama.update({
        where: { id: data.aramaId },
        data: { durum: "hata", hataMesaji, updatedAt: new Date() },
      });
      this.emit(data.tenantId, { aramaId: data.aramaId, durum: "hata", hataMesaji });
      this.logger.error(`Arama kayıt hatası (charge zaten yazıldı): ${data.aramaId} — ${hataMesaji}`);
    }
  }
}
