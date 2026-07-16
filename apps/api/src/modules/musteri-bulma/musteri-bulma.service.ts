/**
 * MusteriBulmaService — arama başlatma/listeleme/silme iş mantığı
 * (MODULE-STANDARD §1.3, §1.7, §1.17).
 *
 * Tenant izolasyonu: prisma.forCurrentTenant() (RLS fail-closed).
 *
 * Kota (v2 — istek bazlı): kota birimi bir ARAMA değil, bir SerpAPI İSTEĞİdir
 * (sayfa çağrısı) — SerpAPI böyle ücretlendirir. `kaynak:"sayac"` → KotaService
 * kullanımı `audit_log`'taki `musteri_bulma.arama.istek` sayısından OTOMATİK sayar
 * (§1.16 deseni); özel mevcutSayim callback'ine gerek yok. Charge (bu action'ın
 * audit'e yazılması) BURADA DEĞİL worker.ts'te, HER başarılı SerpAPI sayfa
 * çağrısından sonra yazılır — silme kotayı geri VERMEZ (audit append-only),
 * başarısız istek fatura EDİLMEZ (plan kararları a/b, v1'den korunmuştur).
 *
 * POST /aramalar yalnız bir ÖN-KONTROL yapar (kalan kota 0 ise arama hiç
 * kuyruğa girmez) + bir kez "arama.olustur" audit yazar (İşlem Günlüğü "kim ne
 * aradı" — bu artık kota tüketmez, yalnız kayıt amaçlı).
 */
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Queue, ConnectionOptions } from "bullmq";
import IORedis, { Redis } from "ioredis";
import { PrismaService } from "../../core/prisma/prisma.service";
import { AuditService } from "../../common/audit.service";
import { KotaService } from "../../core/kota/kota.service";
import { notFound, validation } from "../../common/errors";
import type { CurrentUser } from "../../common/decorators/current-user.decorator";
import { hedefResolve } from "./data/tr-konumlar";
import { ILCE_ZOOM } from "./musteri-bulma.serpapi";
import { MUSTERI_BULMA_QUEUE, type AramaJob } from "./queue";
import type { CreateAramaDto, ListeAramaQuery } from "./dto/arama.dto";

export const MODUL_ID = "musteri_bulma";
export const KOTA_KEY = "aylikIstekKotasi";
/** Kota charge action'ı — manifest kotaSemasi[0].action ile BİREBİR aynı olmalı. */
export const ISTEK_ACTION = "musteri_bulma.arama.istek";

export interface KotaDurumDto {
  limit: number | null;
  kullanim: number;
  kalan: number | null;
}

@Injectable()
export class MusteriBulmaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MusteriBulmaService.name);
  private connection!: Redis;
  private queue!: Queue<AramaJob>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly kota: KotaService,
  ) {}

  onModuleInit(): void {
    this.connection = new IORedis(process.env.REDIS_URL ?? "redis://localhost:6399", {
      maxRetriesPerRequest: null,
    });
    this.queue = new Queue(MUSTERI_BULMA_QUEUE, {
      connection: this.connection as unknown as ConnectionOptions,
    }) as Queue<AramaJob>;
  }

  async onModuleDestroy(): Promise<void> {
    await this.queue?.close();
    await this.connection?.quit();
  }

  // ---------------------------------------------------------------------------
  // Kota durumu — panelde "kalan kota" göstergesi (GET /musteri-bulma/kota)
  // ---------------------------------------------------------------------------
  async kotaDurum(tenantId: string): Promise<KotaDurumDto> {
    const { limit, kullanim } = await this.kota.kotaKontrol(tenantId, MODUL_ID, KOTA_KEY);
    return { limit, kullanim, kalan: limit == null ? null : Math.max(0, limit - kullanim) };
  }

  // ---------------------------------------------------------------------------
  // Oluştur — kota ÖN-KONTROL (0 kalan → forbidden) → satır → enqueue
  // ---------------------------------------------------------------------------
  async olustur(dto: CreateAramaDto, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const hedef = hedefResolve(dto.ilSlug, dto.ilceSlug);
    if (!hedef) {
      throw validation({ ilSlug: "İl/ilçe bulunamadı" }, "Geçersiz konum seçimi");
    }

    // kaynak="sayac" → KotaService kullanımı audit_log'tan kendisi sayar (callback yok).
    await this.kota.kotaKontrolVeUyar(tenantId, MODUL_ID, KOTA_KEY);

    // Aramanın "merkezi" ilk tarama noktasıdır — il geneli aramada bu yalnız kayıt
    // amaçlıdır, gerçek tarama noktalarının tamamı job payload'ında gider.
    const merkez = hedef.noktalar[0];

    const arama = await client.musteriBulmaArama.create({
      data: {
        tenantId,
        sektor: dto.sektor,
        il: hedef.il,
        ilce: hedef.ilce,
        lat: merkez.lat,
        lng: merkez.lng,
        zoom: ILCE_ZOOM,
        durum: "bekliyor",
        createdBy: user.userId,
        updatedBy: user.userId,
      },
    });

    await this.audit.log({
      action: "musteri_bulma.arama.olustur",
      resourceType: "musteri_bulma_arama",
      resourceId: arama.id,
      newValue: {
        sektor: dto.sektor,
        il: hedef.il,
        ilce: hedef.ilce,
        taramaNoktasi: hedef.noktalar.length,
      },
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    await this.queue.add(
      "ara",
      {
        aramaId: arama.id,
        tenantId,
        userId: user.userId,
        sektor: dto.sektor,
        hedefIl: hedef.il,
        hedefIlce: hedef.ilce,
        noktalar: hedef.noktalar,
        zoom: ILCE_ZOOM,
      },
      { attempts: 2, backoff: { type: "exponential", delay: 10_000 }, removeOnComplete: 200, removeOnFail: 500 },
    );

    this.logger.log(
      `Arama kuyruğa alındı: ${arama.id} (${dto.sektor} @ ${hedef.il}/${hedef.ilce ?? "il geneli"}, ${hedef.noktalar.length} nokta)`,
    );
    return arama;
  }

  // ---------------------------------------------------------------------------
  // Liste
  // ---------------------------------------------------------------------------
  async liste(query: ListeAramaQuery, _user: CurrentUser) {
    const { durum, page, limit } = query;
    const client = this.prisma.forCurrentTenant();

    const where = {
      deletedAt: null,
      ...(durum ? { durum } : {}),
    };

    const [toplam, kayitlar] = await Promise.all([
      client.musteriBulmaArama.count({ where }),
      client.musteriBulmaArama.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return { kayitlar, meta: { page, limit, total: toplam, totalPages: Math.ceil(toplam / limit) } };
  }

  // ---------------------------------------------------------------------------
  // Detay (+ sonuçlar)
  // ---------------------------------------------------------------------------
  async bul(id: string, _user: CurrentUser) {
    const client = this.prisma.forCurrentTenant();
    const arama = await client.musteriBulmaArama.findFirst({
      where: { id, deletedAt: null },
      include: { sonuclar: { orderBy: { createdAt: "asc" } } },
    });
    if (!arama) throw notFound("Arama bulunamadı");
    return arama;
  }

  /**
   * Dışa aktarım — lead listesine (hassas ticari veri) erişim, §1.7 gereği loglanır.
   */
  async disariAktar(id: string, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const arama = await this.bul(id, user);

    await this.audit.log({
      action: "musteri_bulma.arama.disari_aktar",
      resourceType: "musteri_bulma_arama",
      resourceId: id,
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return arama;
  }

  // ---------------------------------------------------------------------------
  // Soft delete — audit kalır (kota geri gelmez, plan kararı)
  // ---------------------------------------------------------------------------
  async sil(id: string, user: CurrentUser, ip: string | null) {
    const tenantId = user.tenantId!;
    const client = this.prisma.forCurrentTenant();

    const eskiKayit = await client.musteriBulmaArama.findFirst({ where: { id, deletedAt: null } });
    if (!eskiKayit) throw notFound("Arama bulunamadı");

    await client.musteriBulmaArama.update({
      where: { id },
      data: { deletedAt: new Date(), updatedBy: user.userId, updatedAt: new Date() },
    });

    await this.audit.log({
      action: "musteri_bulma.arama.sil",
      resourceType: "musteri_bulma_arama",
      resourceId: id,
      oldValue: eskiKayit,
      actorUserId: user.userId,
      tenantId,
      ip,
    });

    return { silindi: true };
  }
}
