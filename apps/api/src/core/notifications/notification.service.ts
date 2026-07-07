/**
 * NotificationService — Bildirim Çekirdek Servisi (BACKEND.md §5.5, SCHEMA.md §3.7-3.9).
 *
 * `notify()` kapısı — imza SABİT (BACKEND.md §5.5, AlertsService.raise deseni):
 *   notification INSERT → hedef çözümü (capability/userIds/rol) →
 *   her hedef kullanıcı için notification_receipt INSERT →
 *   RealtimeService.emitToUser(userId, "notification.yeni", …).
 *
 * ANA SESSION KİLİTLİ KARARI: tüm notify() yazımları (misafir-tetiklemeli dahil)
 * `this.prisma.forTenant(params.tenantId)` ile yapılır — `tenantId` kapıya explicit
 * parametre olarak gelir, `SET LOCAL app.tenant_id` yapıldığı için RLS WITH CHECK
 * geçer ve bypass GEREKMEZ (mevcut `qr-menu.service.ts` → `publicGarsonCagir`
 * deseniyle birebir). `prisma.admin` (RLS-bypass) burada KULLANILMAZ — notification/
 * notification_receipt tenant_id + RLS taşıdığından bypass'a uygun değildir
 * (system_alert'in aksine — bkz. AlertsService.raise).
 *
 * Realtime hatası bildirim üretimini BLOKLAMAZ — try/catch yut + log
 * (AlertsService.tryEmail/tryTelegram deseni).
 *
 * Push kanalı (Faz C): `kanallar` içinde "push" varsa BullMQ `push` kuyruğuna iş
 * atılır (bkz. tryQueuePush → PushQueueService.enqueue → PushProcessor/web-push).
 *
 * Okuma tarafı (list/unreadCount/markRead/markAllRead): kendi bildirimini görmek
 * için ek capability gerekmez — yalnız auth + RLS (tenant) + user_id filtresi
 * (SCHEMA.md §3.8 — kişi izolasyonu RLS kapsamı DEĞİL, servis katmanı sorumluluğu).
 */
import { Injectable, Logger, Optional } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { anyMatch } from "@kodbox/capability";

import { PrismaService } from "../prisma/prisma.service";
import type { TenantClient } from "../prisma/tenant-extension";
import { RealtimeService } from "../realtime/realtime.service";
import { PushQueueService } from "./push-queue.service";
import { notFound } from "../../common/errors";

/**
 * Frontend deep-link kökü — push payload'ındaki `url` alanı için (SECURITY.md §10.1).
 * Mevcut desenle birebir (auth.service.ts / firmalar.service.ts → WEB_BASE_URL).
 */
const WEB_BASE_URL = process.env.WEB_BASE_URL ?? "https://my.kodbox.com.tr";

/* ------------------------------------------------------------------ */
/* NotifyParams / BildirimHedef — imza SABİT (BACKEND.md §5.5)          */
/* ------------------------------------------------------------------ */

export type BildirimHedef =
  | { capability: string }
  | { userIds: string[] }
  | { rol: "tenant_admin" | "tenant_user" };

export interface NotifyParams {
  tenantId: string;
  /** 3-segment, örn. "qr.garson_cagri.yeni" */
  tur: string;
  baslik: string;
  govde?: string;
  veri?: Record<string, unknown>;
  onem: "info" | "uyari" | "kritik";
  hedef: BildirimHedef;
  /** örn. "qr", "core" */
  kaynakModul: string;
  /** default ["inapp", "push"] */
  kanallar?: Array<"inapp" | "push">;
}

/* ------------------------------------------------------------------ */
/* Okuma tarafı DTO'ları                                                */
/* ------------------------------------------------------------------ */

export interface BildirimOzetDto {
  /** notification.id — deep-link/okundu işaretleme bu id ile yapılır */
  id: string;
  tur: string;
  baslik: string;
  govde: string | null;
  veri: unknown;
  onem: "info" | "uyari" | "kritik";
  kaynakModul: string;
  createdAt: string;
  /** null = okunmadı */
  okunduAt: string | null;
}

export interface BildirimListeResult {
  data: BildirimOzetDto[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly realtime?: RealtimeService,
    @Optional() private readonly pushQueue?: PushQueueService,
  ) {}

  /* ================================================================== */
  /* notify() — fan-out-on-write kapısı                                   */
  /* ================================================================== */

  async notify(params: NotifyParams): Promise<void> {
    const db = this.prisma.forTenant(params.tenantId);
    const kanallar = params.kanallar ?? ["inapp", "push"];

    // 1) notification INSERT (createdBy her zaman NULL — imzada actor alanı yok;
    //    misafir-tetiklemeli olaylarla aynı şekilde SCHEMA.md §3.7 NULL'a izin verir).
    const notification = await db.notification.create({
      data: {
        tenantId: params.tenantId,
        tur: params.tur,
        baslik: params.baslik,
        govde: params.govde ?? null,
        veri: (params.veri ?? undefined) as unknown as Prisma.InputJsonValue | undefined,
        onem: params.onem,
        kaynakModul: params.kaynakModul,
      },
    });

    // 2) Hedef çözümü
    const hedefUserIds = await this.resolveHedefKullanicilar(params.hedef, db);

    // 3) notification_receipt INSERT — hedef her kullanıcı için bir satır
    if (hedefUserIds.length > 0) {
      await db.notificationReceipt.createMany({
        data: hedefUserIds.map((userId) => ({
          tenantId: params.tenantId,
          notificationId: notification.id,
          userId,
        })),
        skipDuplicates: true,
      });
    }

    // 4) Realtime — inapp kanalı; hata bildirim üretimini bloklamaz (yutulur + loglanır)
    if (kanallar.includes("inapp")) {
      for (const userId of hedefUserIds) {
        try {
          this.realtime?.emitToUser(userId, "notification.yeni", {
            id: notification.id,
            tur: notification.tur,
            baslik: notification.baslik,
            govde: notification.govde,
            veri: notification.veri,
            onem: notification.onem,
            kaynakModul: notification.kaynakModul,
            createdAt: notification.createdAt,
          });
        } catch (err) {
          this.logger.error(
            `Realtime bildirim gönderilemedi (userId=${userId}): ${String(err)}`,
          );
        }
      }
    }

    // 5) Push kanalı — BullMQ 'push' kuyruğuna iş atılır (VAPID, Faz C).
    if (kanallar.includes("push")) {
      this.tryQueuePush(hedefUserIds, {
        id: notification.id,
        tenantId: params.tenantId,
        baslik: notification.baslik,
        govde: notification.govde,
        veri: notification.veri,
      });
    }
  }

  /**
   * Hedef kitleyi kullanıcı id listesine çözer (BACKEND.md §5.5).
   *   - userIds: doğrudan verilen id'ler (aktif + bu tenant'a ait olanlar)
   *   - rol: tenant içindeki o roldeki tüm aktif kullanıcılar
   *   - capability: firmanın entitlement'ı kapsıyorsa → tenant_admin'ler (grant'tan
   *     muaf, AbilityService ile aynı istisna) + entitlement ∩ grant sağlayan tenant_user'lar
   */
  private async resolveHedefKullanicilar(
    hedef: BildirimHedef,
    db: TenantClient,
  ): Promise<string[]> {
    if ("userIds" in hedef) {
      const users = await db.user.findMany({
        where: { id: { in: hedef.userIds }, deletedAt: null },
        select: { id: true },
      });
      return users.map((u) => u.id);
    }

    if ("rol" in hedef) {
      const users = await db.user.findMany({
        where: { rol: hedef.rol, deletedAt: null },
        select: { id: true },
      });
      return users.map((u) => u.id);
    }

    // hedef.capability
    const cap = hedef.capability;
    const entitlements = await db.entitlement.findMany({
      select: { capabilityKey: true },
    });
    const entitlementKeys = entitlements.map((e) => e.capabilityKey);

    if (!anyMatch(entitlementKeys, cap)) {
      // Firma bu capability'e sahip değil — kimse bildirim almaz.
      return [];
    }

    // tenant_admin: grant'tan muaf, entitlement yeterli (AbilityService ile aynı istisna)
    const [adminler, kullanicilar, grants] = await Promise.all([
      db.user.findMany({
        where: { rol: "tenant_admin", deletedAt: null },
        select: { id: true },
      }),
      db.user.findMany({
        where: { rol: "tenant_user", deletedAt: null },
        select: { id: true },
      }),
      db.grant.findMany({
        select: { userId: true, capabilityKey: true },
      }),
    ]);

    const grantKeysByUser = new Map<string, string[]>();
    for (const g of grants) {
      const list = grantKeysByUser.get(g.userId) ?? [];
      list.push(g.capabilityKey);
      grantKeysByUser.set(g.userId, list);
    }

    // tenant_user: entitlement ∩ grant (grant kendi capability pattern'i cap'i kapsamalı)
    const yetkiliKullanicilar = kullanicilar
      .filter((u) => anyMatch(grantKeysByUser.get(u.id) ?? [], cap))
      .map((u) => u.id);

    return [...adminler.map((a) => a.id), ...yetkiliKullanicilar];
  }

  /**
   * `tryQueuePush` PRIVATE bir yardımcıdır — BACKEND.md §5.5'teki "sabit imza" yalnız
   * public `notify()` kapısını bağlar; bu yardımcı serbestçe genişletilebilir (ANA SESSION
   * kararı #1). BullMQ 'push' kuyruğuna iş atar; hata bildirim üretimini BLOKLAMAZ
   * (AlertsService.tryEmail/tryTelegram deseni — yut + logla).
   *
   * Payload minimal tutulur (SECURITY.md §10.1): id + baslik + kısa govde + url.
   * `url`: `veri.url` verilmişse onu kullanır (mutlak URL'e çevrilir), yoksa genel
   * `/bildirimler` listesine düşer — SECURITY.md §10.1 "tıklanınca ... mevcut liste ile
   * tam veri çekilir" cümlesiyle uyumlu (tur→rota eşlemesi FRONTEND.md'nin kendi
   * `resolveBildirimUrl` sorumluluğudur — burada tekrarlanmaz).
   */
  private tryQueuePush(
    userIds: string[],
    notification: {
      id: string;
      tenantId: string;
      baslik: string;
      govde: string | null;
      veri: unknown;
    },
  ): void {
    if (!this.pushQueue || userIds.length === 0) return;

    const veri = (notification.veri ?? {}) as { url?: unknown };
    const relatifVeyaMutlakUrl =
      typeof veri.url === "string" && veri.url.length > 0 ? veri.url : "/bildirimler";
    const url = relatifVeyaMutlakUrl.startsWith("http")
      ? relatifVeyaMutlakUrl
      : `${WEB_BASE_URL}${relatifVeyaMutlakUrl}`;

    this.pushQueue
      .enqueue({
        tenantId: notification.tenantId,
        userIds,
        payload: {
          id: notification.id,
          baslik: notification.baslik,
          govde: notification.govde,
          url,
        },
      })
      .catch((err: unknown) => {
        this.logger.error(`Push kuyruğuna eklenemedi: ${String(err)}`);
      });
  }

  /* ================================================================== */
  /* Okuma tarafı — kendi bildirimlerim (tenant + user filtreli)          */
  /* ================================================================== */

  async list(
    userId: string,
    tenantId: string | null,
    page = 1,
    limit = 20,
  ): Promise<BildirimListeResult> {
    if (!tenantId) {
      return { data: [], meta: { page, limit, total: 0, totalPages: 0 } };
    }

    const db = this.prisma.forTenant(tenantId);
    const p = Math.max(1, page);
    const l = Math.min(100, Math.max(1, limit));
    const skip = (p - 1) * l;

    const where = { userId, notification: { deletedAt: null } };

    const [receipts, total] = await Promise.all([
      db.notificationReceipt.findMany({
        where,
        include: { notification: true },
        orderBy: { createdAt: "desc" },
        skip,
        take: l,
      }),
      db.notificationReceipt.count({ where }),
    ]);

    return {
      data: receipts.map((r) => ({
        id: r.notification.id,
        tur: r.notification.tur,
        baslik: r.notification.baslik,
        govde: r.notification.govde,
        veri: r.notification.veri,
        onem: r.notification.onem,
        kaynakModul: r.notification.kaynakModul,
        createdAt: r.notification.createdAt.toISOString(),
        okunduAt: r.readAt?.toISOString() ?? null,
      })),
      meta: { page: p, limit: l, total, totalPages: Math.ceil(total / l) },
    };
  }

  async unreadCount(userId: string, tenantId: string | null): Promise<number> {
    if (!tenantId) return 0;
    const db = this.prisma.forTenant(tenantId);
    return db.notificationReceipt.count({
      where: { userId, readAt: null, notification: { deletedAt: null } },
    });
  }

  /** id = notification.id (kullanıcının kendi receipt'i, aksi halde 404). */
  async markRead(
    userId: string,
    tenantId: string | null,
    notificationId: string,
  ): Promise<void> {
    if (!tenantId) throw notFound("Bildirim bulunamadı");
    const db = this.prisma.forTenant(tenantId);

    const receipt = await db.notificationReceipt.findFirst({
      where: { notificationId, userId },
    });
    if (!receipt) throw notFound("Bildirim bulunamadı");

    if (!receipt.readAt) {
      await db.notificationReceipt.update({
        where: { id: receipt.id },
        data: { readAt: new Date() },
      });
    }

    // Çok-cihaz senkronizasyonu — aynı kullanıcının diğer açık oturumlarına.
    try {
      this.realtime?.emitToUser(userId, "notification.okundu", {
        id: notificationId,
      });
    } catch (err) {
      this.logger.error(`notification.okundu yayınlanamadı: ${String(err)}`);
    }
  }

  async markAllRead(userId: string, tenantId: string | null): Promise<void> {
    if (!tenantId) return;
    const db = this.prisma.forTenant(tenantId);

    await db.notificationReceipt.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });

    try {
      this.realtime?.emitToUser(userId, "notification.okundu", { hepsi: true });
    } catch (err) {
      this.logger.error(`notification.okundu (tümü) yayınlanamadı: ${String(err)}`);
    }
  }
}
