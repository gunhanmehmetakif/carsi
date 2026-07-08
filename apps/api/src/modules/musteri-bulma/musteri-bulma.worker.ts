/**
 * MusteriBulmaWorker — BullMQ worker (mail.processor.ts deseni: onModuleInit/
 * OnModuleDestroy, IORedis, failed handler).
 *
 * RLS notu: worker ayrı bir process bağlamında çalışır (AuthContextMiddleware
 * AsyncLocalStorage'ı burada YOK) → tüm DB yazımları job payload'daki tenantId ile
 * `prisma.forTenant(tenantId)` kullanır (forCurrentTenant() burada patlar).
 *
 * Kota v2 — İSTEK bazlı sayfa döngüsü: SerpAPI istek başına ücretlendirdiğinden
 * (arama başına değil), her sayfa çağrısından ÖNCE `KotaService.kotaKontrol` ile
 * kalan kota kontrol edilir; kota biterse döngü kırılır ve arama o ana kadarki
 * sonuçlarla KISMİ tamamlanır (hata sayılmaz — kullanıcı ne kadar bulunduysa görür).
 * Her başarılı sayfa çağrısından SONRA `ISTEK_ACTION` audit'e yazılır (charge) —
 * silme kotayı geri VERMEZ, ilk sayfa başarısız olursa hiç charge edilmez (karar b).
 *
 * Website sınıflandırma: SerpAPI `website` alanı sosyal medya/pazaryeri linkiyse
 * (facebook/instagram/trendyol/...) o link ilgili `veri` alanına taşınır, `website`
 * boşaltılır ve o sayfa KAZINMAZ (login-duvarlı, kazınamaz) — yalnız gerçek site
 * enrichment'a girer (musteri-bulma.serpapi.ts websiteSiniflandir).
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
import { serpApiTekSayfa, websiteSiniflandir, MAX_SAYFA, type SerpApiPlace } from "./musteri-bulma.serpapi";
import { websiteleriZenginlestir } from "./musteri-bulma.enrichment";
import { MODUL_ID, KOTA_KEY, ISTEK_ACTION } from "./musteri-bulma.service";

const SAYFA_BASI_SONUC = 20;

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

  private async handle(data: AramaJob): Promise<void> {
    const client = this.prisma.forTenant(data.tenantId);

    await client.musteriBulmaArama.update({
      where: { id: data.aramaId },
      data: { durum: "calisiyor", updatedAt: new Date() },
    });
    this.emit(data.tenantId, { aramaId: data.aramaId, durum: "calisiyor", ilerleme: 0 });

    // ---------------------------------------------------------------------
    // 1) Sayfa döngüsü — her sayfadan önce kota kontrol, sonra çağrı + charge
    // ---------------------------------------------------------------------
    const tumSonuclar: SerpApiPlace[] = [];
    let kotaDoldu = false;

    for (let sayfa = 0; sayfa < MAX_SAYFA; sayfa++) {
      const kotaSonuc = await this.kota.kotaKontrol(data.tenantId, MODUL_ID, KOTA_KEY);
      if (kotaSonuc.limit != null && kotaSonuc.kullanim >= kotaSonuc.limit) {
        kotaDoldu = true;
        break;
      }

      let sayfaSonuc;
      try {
        sayfaSonuc = await serpApiTekSayfa({
          sektor: data.sektor,
          lat: data.lat,
          lng: data.lng,
          zoom: data.zoom,
          start: sayfa * SAYFA_BASI_SONUC,
        });
      } catch (err) {
        const hataMesaji = err instanceof Error ? err.message : "SerpAPI hatası";
        if (sayfa === 0) {
          // İlk sayfa hiç başarılı olmadı → charge YOK, tüm arama hata (karar b).
          await client.musteriBulmaArama.update({
            where: { id: data.aramaId },
            data: { durum: "hata", hataMesaji, updatedAt: new Date() },
          });
          this.emit(data.tenantId, { aramaId: data.aramaId, durum: "hata", hataMesaji });
          this.logger.warn(`Arama SerpAPI çağrısı başarısız (charge yok): ${data.aramaId} — ${hataMesaji}`);
          return;
        }
        break; // sonraki sayfa hatası → elimizdekiyle devam
      }

      // CHARGE — bu sayfa başarıyla döndü (sonuç 0 olsa bile ücretli istek yapıldı)
      await this.audit.log({
        action: ISTEK_ACTION,
        resourceType: "musteri_bulma_arama",
        resourceId: data.aramaId,
        actorUserId: data.userId,
        tenantId: data.tenantId,
        ip: null,
      });

      tumSonuclar.push(...sayfaSonuc.sonuclar);
      this.emit(data.tenantId, {
        aramaId: data.aramaId,
        durum: "calisiyor",
        ilerleme: Math.round(((sayfa + 1) / MAX_SAYFA) * 60),
      });

      if (!sayfaSonuc.hasNext) break; // son sayfa
    }

    // ---------------------------------------------------------------------
    // 2) Website sınıflandırma + zenginleştirme + kayıt
    //    Buradan sonraki hata charge'ı GERİ ALMAZ (SerpAPI çağrıları zaten yapıldı).
    // ---------------------------------------------------------------------
    try {
      const siniflandirmalar = tumSonuclar.map((s) => websiteSiniflandir(s.website));
      const gercekSiteler = siniflandirmalar.map((s) => s.gercekSite);
      const zenginlestirmeler = await websiteleriZenginlestir(gercekSiteler);
      this.emit(data.tenantId, { aramaId: data.aramaId, durum: "calisiyor", ilerleme: 90 });

      if (tumSonuclar.length > 0) {
        await client.musteriBulmaSonuc.createMany({
          data: tumSonuclar.map((s, i) => {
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

      const kotaNotu = kotaDoldu
        ? "Aylık SerpAPI istek kotası doldu; sonuçlar kısmi olabilir."
        : null;

      await client.musteriBulmaArama.update({
        where: { id: data.aramaId },
        data: {
          durum: "tamamlandi",
          sonucSayisi: tumSonuclar.length,
          hataMesaji: kotaNotu,
          updatedAt: new Date(),
        },
      });
      this.emit(data.tenantId, {
        aramaId: data.aramaId,
        durum: "tamamlandi",
        sonucSayisi: tumSonuclar.length,
        hataMesaji: kotaNotu ?? undefined,
      });
      this.logger.log(
        `Arama tamamlandı: ${data.aramaId} (${tumSonuclar.length} sonuç${kotaDoldu ? ", kota doldu" : ""})`,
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
