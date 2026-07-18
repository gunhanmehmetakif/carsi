import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from "@nestjs/common";
import { Queue, Worker } from "bullmq";
import type { ConnectionOptions } from "bullmq";
import IORedis from "ioredis";
import { PrismaService } from "../prisma/prisma.service";
import { AlertsService } from "../alerts/alerts.service";
import { FirmaRef, ModulVeriRef, MODUL_TABLOLARI } from "./trash.service";

export const TRASH_PURGE_QUEUE = "trash-purge";

/**
 * TrashProcessor — BullMQ Worker + tekrarlı purge job (DEPLOY.md §6, BUILD CONTRACT §2).
 *
 * - Her saat `purge_at < now() AND restored_at IS NULL` olan trash_item'ları işler.
 * - tur='firma'      → Tenant ve tüm ilgili verisi FK-güvenli sırayla HARD silinir.
 * - tur='modul_veri' → Tek kayıt HARD silinir.
 * - audit_log satırları ASLA silinmez (SCHEMA.md §3.1 append-only).
 * - İşlem hatası → AlertsService.raise (kritik veya uyarı seviyesi).
 *
 * Bağlantı: Queue ve Worker BullMQ gereği ayrı IORedis instance kullanır.
 * ioredis sürüm uyuşmazlığı (5.11.1 vs BullMQ'nun 5.10.1) için bağlantı nesnesi
 * `unknown` üzerinden cast edilir — runtime'da API uyumludur.
 */
@Injectable()
export class TrashProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TrashProcessor.name);

  // unknown türü: BullMQ'nun ioredis sürümü (5.10.1) ile
  // projemizin ioredis sürümü (5.11.1) arasındaki tip çakışmasını çözer.
  // Sınıf özelliği tiplerini geniş tutuyoruz; BullMQ'ya geçerken cast yapılır.
  private queueRedis!: IORedis;
  private workerRedis!: IORedis;
  private purgeQueue!: Queue;
  private worker!: Worker;

  constructor(
    private readonly prisma: PrismaService,
    private readonly alerts: AlertsService,
  ) {}

  onModuleInit(): void {
    const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";

    // Queue ve Worker BullMQ gereği ayrı bağlantı kullanır (blocking komut çakışmasını önler)
    this.queueRedis = new IORedis(redisUrl, { maxRetriesPerRequest: null });
    this.workerRedis = new IORedis(redisUrl, { maxRetriesPerRequest: null });

    // ioredis@5.11.1 vs BullMQ'nun iç ioredis@5.10.1 tip uyuşmazlığını
    // unknown üzerinden çöz — runtime'da tamamen uyumlu (aynı API seti).
    this.purgeQueue = new Queue(TRASH_PURGE_QUEUE, {
      connection: this.queueRedis as unknown as ConnectionOptions,
    });

    this.worker = new Worker(
      TRASH_PURGE_QUEUE,
      async () => {
        await this.runPurge();
      },
      {
        connection: this.workerRedis as unknown as ConnectionOptions,
      },
    );

    // İş seviyesinde başarısızlık → kritik operasyonel uyarı
    this.worker.on("failed", (_job, err) => {
      void this.alerts
        .raise({
          severity: "kritik",
          kaynak: "trash-purge",
          mesaj: `Purge işi başarısız: ${err.message}`,
        })
        .catch(() => undefined);
    });

    // Tekrarlı job — her 1 saatte bir çalışır
    void this.ensureRepeatJob();
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.purgeQueue?.close();
    // Worker önce kapanmalı (bağlantıyı serbest bırakır)
    await this.workerRedis?.quit();
    await this.queueRedis?.quit();
  }

  // ---------------------------------------------------------------------------
  // Tekrarlı job kurulumu
  // ---------------------------------------------------------------------------

  /**
   * Her 1 saatte bir çalışacak tekrarlı purge job'ını ekler.
   * BullMQ repeat key deduplication'ı ile aynı job tekrar eklenmez.
   */
  private async ensureRepeatJob(): Promise<void> {
    try {
      await this.purgeQueue.add(
        "purge",
        {},
        {
          repeat: { every: 60 * 60 * 1000 }, // 1 saat (ms)
          removeOnComplete: 10,
          removeOnFail: 50,
        },
      );
      this.logger.log("Trash-purge tekrarlı job hazır (her 1 saat).");
    } catch (err) {
      this.logger.warn(`Tekrarlı purge job eklenemedi: ${String(err)}`);
    }
  }

  // ---------------------------------------------------------------------------
  // Ana purge döngüsü
  // ---------------------------------------------------------------------------

  /**
   * Tüm purge-eligible trash_item'ları işler.
   * Firma öğeleri önce işlenir — tenant hard-delete tüm modül verilerini ve
   * ilgili trash_item'ları da temizler.
   */
  private async runPurge(): Promise<void> {
    const now = new Date();

    const items = await this.prisma.admin.trashItem.findMany({
      where: {
        purgeAt: { lt: now },
        restoredAt: null,
      },
    });

    if (items.length === 0) {
      this.logger.debug("Purge edilecek trash_item yok.");
      return;
    }

    this.logger.log(`${items.length} trash_item purge ediliyor…`);

    // Firma öğeleri önce — bunlar tenant + tüm modül verisini temizler
    const firmaItems = items.filter((i) => i.tur === "firma");
    const modulItems = items.filter((i) => i.tur === "modul_veri");

    // Firma purge'ında silinen tenant ID'leri — modül öğeleri için atla
    const silenenTenantIdleri = new Set<string>();

    for (const item of firmaItems) {
      // resourceRef Prisma JSON → double-cast (runtime güvenli: plain obje)
      const ref = item.resourceRef as unknown as FirmaRef;
      try {
        await this.purgeFirma(ref.tenantId);
        silenenTenantIdleri.add(ref.tenantId);
        this.logger.log(`Firma hard-silindi: tenant=${ref.tenantId}`);
      } catch (err) {
        this.logger.error(`Firma purge hatası (trashItem=${item.id}): ${String(err)}`);
        await this.alerts
          .raise({
            severity: "kritik",
            kaynak: "trash-purge",
            mesaj: `Firma hard-delete başarısız (trashItem=${item.id}): ${String(err)}`,
          })
          .catch(() => undefined);
      }
    }

    for (const item of modulItems) {
      // resourceRef Prisma JSON → double-cast (runtime güvenli: plain obje)
      const ref = item.resourceRef as unknown as ModulVeriRef;

      // Bu tenant firma purge ile zaten silindiyse modül öğesi de gitti
      if (silenenTenantIdleri.has(ref.tenantId)) continue;

      // Trash_item hâlâ var mı? (Firma purge tarafından silinmiş olabilir)
      const halaVarMi = await this.prisma.admin.trashItem
        .findUnique({ where: { id: item.id } })
        .catch(() => null);
      if (!halaVarMi) continue;

      try {
        await this.purgeModulVeri(ref, item.id);
        this.logger.log(`Modül verisi hard-silindi: ${ref.tablo}#${ref.id}`);
      } catch (err) {
        this.logger.error(`Modül purge hatası (trashItem=${item.id}): ${String(err)}`);
        await this.alerts
          .raise({
            severity: "uyari",
            kaynak: "trash-purge",
            mesaj: `Modül veri hard-delete başarısız (trashItem=${item.id}): ${String(err)}`,
          })
          .catch(() => undefined);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Hard-delete yardımcıları
  // ---------------------------------------------------------------------------

  /**
   * Firma (tenant) hard-delete — tüm tenant verisi FK-güvenli sırayla fiziksel olarak silinir.
   *
   * Sıra (FK bağımlılıklarına göre):
   *   1. Kullanıcılara bağlı: session, auth_token, recovery_code, grant
   *   2. Direkt tenant'a bağlı: entitlement, tenant_module
   *   3. Kullanıcıların kendisi
   *   4. Modül tabloları (tenant_id ile; tablo henüz yoksa sessiz geç)
   *   5. Firmanın DEK'i — CRYPTO-SHREDDING (SECURITY.md §13)
   *   6. Tenant'a ait trash_item'lar (mevcut dahil)
   *   7. Tenant kaydının kendisi
   *
   * audit_log: tenant_id yalnızca UUID alanı (FK yok); satırlar SILINMEZ (SCHEMA.md §3.1).
   */
  private async purgeFirma(tenantId: string): Promise<void> {
    // 1. Tenant'a ait kullanıcı ID'lerini topla
    const users = await this.prisma.admin.user.findMany({
      where: { tenantId },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);

    if (userIds.length > 0) {
      // Kullanıcılara bağlı kayıtları sil (FK sırasına dikkat)
      await this.prisma.admin.session.deleteMany({
        where: { userId: { in: userIds } },
      });
      await this.prisma.admin.authToken.deleteMany({
        where: { userId: { in: userIds } },
      });
      await this.prisma.admin.recoveryCode.deleteMany({
        where: { userId: { in: userIds } },
      });
      await this.prisma.admin.grant.deleteMany({
        where: { userId: { in: userIds } },
      });
    }

    // 2. Doğrudan tenant bağlı kayıtlar
    await this.prisma.admin.entitlement.deleteMany({ where: { tenantId } });
    await this.prisma.admin.tenantModule.deleteMany({ where: { tenantId } });

    // 3. Kullanıcıların kendisi (bağımlı kayıtlar silindikten sonra)
    await this.prisma.admin.user.deleteMany({ where: { tenantId } });

    // 4. Modül tabloları — henüz var olmayabilir (graceful skip)
    for (const tablo of MODUL_TABLOLARI) {
      try {
        await this.prisma.admin.$executeRawUnsafe(
          `DELETE FROM "${tablo}" WHERE tenant_id = $1::uuid`,
          tenantId,
        );
      } catch {
        // Tablo yoksa veya FK hatası varsa sessiz devam
      }
    }

    // 5. CRYPTO-SHREDDING — firmanın DEK'ini imha et (SECURITY.md §13).
    //    DEK gidince, adım 4'te bir tabloyu ıskalamış olsak ya da bir yedekte
    //    ciphertext kalsa bile o firmanın tüm PII'si O(1) işlemle kalıcı olarak
    //    okunamaz hale gelir — KVKK "silme hakkı" için satır satır silmeye gerek yok.
    //    (Adım 7'deki tenant.delete FK CASCADE ile bunu zaten yapardı; bu açık adım
    //    niyet netliği ve — geçmiş bir purge ile — tutarlılık içindir. Idempotent.)
    await this.prisma.admin.tenantDek
      .deleteMany({ where: { tenantId } })
      .catch((err: unknown) => {
        this.logger.warn(`DEK imhası atlandı (tenant=${tenantId}): ${String(err)}`);
      });

    // 6. Bu tenant'ın tüm trash_item'ları (mevcut purge öğesi dahil)
    await this.prisma.admin.trashItem.deleteMany({ where: { tenantId } });

    // 7. Tenant kaydının kendisi — zaten silinmişse (ya da yok) hata yutulur
    await this.prisma.admin.tenant
      .delete({ where: { id: tenantId } })
      .catch((err: unknown) => {
        this.logger.warn(`Tenant delete atlandı (tenant=${tenantId}): ${String(err)}`);
      });
  }

  /**
   * Modül verisi hard-delete — tek kaydı fiziksel olarak siler.
   * tablo MODUL_TABLOLARI allowlist ile doğrulanır (SQL injection önlemi).
   */
  private async purgeModulVeri(ref: ModulVeriRef, trashItemId: string): Promise<void> {
    if (!MODUL_TABLOLARI.has(ref.tablo)) {
      throw new Error(`Bilinmeyen modül tablosu: "${ref.tablo}"`);
    }
    // Kaydı fiziksel sil
    await this.prisma.admin.$executeRawUnsafe(
      `DELETE FROM "${ref.tablo}" WHERE id = $1::uuid`,
      ref.id,
    );
    // Trash item'ı temizle
    await this.prisma.admin.trashItem
      .delete({ where: { id: trashItemId } })
      .catch(() => undefined);
  }
}
