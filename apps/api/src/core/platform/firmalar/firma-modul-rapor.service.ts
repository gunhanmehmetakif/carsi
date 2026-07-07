/**
 * FirmaModulRaporService — firma-modül işlem günlüğü + zaman-bazlı rapor +
 * domain KPI (MODULE-STANDARD.md §1.16 "Modül İşlem Günlüğü & Raporları").
 *
 * Log + zaman-bazlı rapor JENERİKTİR: `audit_log`'tan `action LIKE '<modul>.%'`
 * + `tenant_id` filtresiyle — modül başına ek kod gerekmez (her modülde çalışır,
 * modül audit'e doğru action yazdığı sürece — checklist §2.6). Domain KPI
 * opsiyoneldir: yalnız `ModulRaporProvider` sağlayan modüllerde dolar (bkz.
 * `MODUL_RAPOR_PROVIDERS` token'ı, cross-module gate deseniyle aynı yaklaşım).
 *
 * Tümü `prisma.admin` (RLS bypass, platform görünümü) ile salt-okunur.
 */
import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { ModulRaporProvider, ModulRaporKpi } from "@kodbox/module-contract";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../../../common/audit.service";
import { notFound } from "../../../common/errors";
import { MODUL_RAPOR_PROVIDERS } from "./firmalar.tokens";

type Aralik = "gunluk" | "aylik" | "yillik";

interface AralikAyari {
  unit: "day" | "month" | "year";
  interval: string;
  pencereBaslangic: () => Date;
}

const ARALIK_AYARLARI: Record<Aralik, AralikAyari> = {
  gunluk: {
    unit: "day",
    interval: "1 day",
    pencereBaslangic: () => {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - 29); // son 30 gün (bugün dahil)
      return d;
    },
  },
  aylik: {
    unit: "month",
    interval: "1 month",
    pencereBaslangic: () => {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(1);
      d.setMonth(d.getMonth() - 11); // son 12 ay
      return d;
    },
  },
  yillik: {
    unit: "year",
    interval: "1 year",
    pencereBaslangic: () => {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setMonth(0, 1);
      d.setFullYear(d.getFullYear() - 4); // son 5 yıl
      return d;
    },
  },
};

/** Bucket zaman damgasını aralığa göre kısa etikete çevirir. */
function kovaEtiketi(bucket: Date, aralik: Aralik): string {
  const iso = bucket.toISOString();
  if (aralik === "gunluk") return iso.slice(0, 10); // 2026-07-01
  if (aralik === "aylik") return iso.slice(0, 7); // 2026-07
  return iso.slice(0, 4); // 2026
}

export interface FirmaModulKovaSonuc {
  bucket: Date;
  adet: number;
}
export interface FirmaModulKirilimSonuc {
  action: string;
  adet: number;
}

@Injectable()
export class FirmaModulRaporService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(MODUL_RAPOR_PROVIDERS)
    private readonly kpiSaglayicilar: ModulRaporProvider[],
  ) {}

  /** Firma + modül varlık kontrolü (modulKaldir'daki desenle aynı — 404 fail-fast). */
  private async assertFirmaVeModulVar(tenantId: string, modulId: string): Promise<void> {
    const [firma, modul] = await Promise.all([
      this.prisma.admin.tenant.findUnique({ where: { id: tenantId } }),
      this.prisma.admin.module.findUnique({ where: { id: modulId } }),
    ]);
    if (!firma) throw notFound("Firma bulunamadı");
    if (!modul) throw notFound(`Modül bulunamadı: ${modulId}`);
  }

  /**
   * GET .../gunluk — sayfalı işlem günlüğü (action LIKE '<modul>.%').
   * Aktör adları tek ek sorguda çözülür (N+1 önlenir).
   */
  async firmaModulGunluk(
    tenantId: string,
    modulId: string,
    page: number,
    limit: number,
  ) {
    await this.assertFirmaVeModulVar(tenantId, modulId);

    const skip = (page - 1) * limit;
    const where = {
      tenantId,
      action: { startsWith: `${modulId}.` },
    };

    const [kayitlar, total] = await Promise.all([
      this.prisma.admin.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      this.prisma.admin.auditLog.count({ where }),
    ]);

    const aktorIds = Array.from(
      new Set(kayitlar.map((k) => k.actorUserId).filter((id): id is string => !!id)),
    );
    const aktorler = aktorIds.length
      ? await this.prisma.admin.user.findMany({
          where: { id: { in: aktorIds } },
          select: { id: true, ad: true },
        })
      : [];
    const aktorAdMap = new Map(aktorler.map((u) => [u.id, u.ad]));

    return {
      data: kayitlar.map((k) => ({
        id: k.id,
        actorUserId: k.actorUserId,
        aktorAdi: k.actorUserId ? (aktorAdMap.get(k.actorUserId) ?? null) : null,
        action: k.action,
        resourceType: k.resourceType,
        resourceId: k.resourceId,
        oldValue: k.oldValue,
        newValue: k.newValue,
        createdAt: k.createdAt.toISOString(),
      })),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * GET .../rapor?aralik= — zaman-bazlı işlem kovaları (sıfır-dolgulu, sürekli
   * seri) + işlem türü kırılımı. Postgres `generate_series` ile boş dönemler
   * de gösterilir (mini grafik sürekli olsun diye).
   */
  async firmaModulRapor(tenantId: string, modulId: string, aralik: Aralik) {
    await this.assertFirmaVeModulVar(tenantId, modulId);

    const ayar = ARALIK_AYARLARI[aralik];
    const pencereBaslangic = ayar.pencereBaslangic();
    const likePattern = `${modulId}.%`;

    const [kovaSonuclari, kirilimSonuclari] = await Promise.all([
      this.prisma.admin.$queryRaw<FirmaModulKovaSonuc[]>(Prisma.sql`
        WITH kovalar AS (
          SELECT generate_series(
            date_trunc(${ayar.unit}, ${pencereBaslangic}::timestamptz),
            date_trunc(${ayar.unit}, now()),
            ${ayar.interval}::interval
          ) AS bucket
        )
        SELECT k.bucket AS bucket, COALESCE(count(a.id), 0)::int AS adet
        FROM kovalar k
        LEFT JOIN audit_log a
          ON date_trunc(${ayar.unit}, a.created_at) = k.bucket
          AND a.tenant_id = ${tenantId}::uuid
          AND a.action LIKE ${likePattern}
        GROUP BY k.bucket
        ORDER BY k.bucket ASC
      `),
      this.prisma.admin.$queryRaw<FirmaModulKirilimSonuc[]>(Prisma.sql`
        SELECT action, count(*)::int AS adet
        FROM audit_log
        WHERE tenant_id = ${tenantId}::uuid
          AND action LIKE ${likePattern}
          AND created_at >= ${pencereBaslangic}
        GROUP BY action
        ORDER BY adet DESC
      `),
    ]);

    const kovalar = kovaSonuclari.map((k) => ({
      etiket: kovaEtiketi(new Date(k.bucket), aralik),
      deger: k.adet,
    }));
    const kirilim = kirilimSonuclari.map((k) => ({ action: k.action, adet: k.adet }));
    const toplam = kirilim.reduce((s, k) => s + k.adet, 0);

    return { aralik, kovalar, kirilim, toplam };
  }

  /**
   * GET .../kpi — o firmanın domain KPI'ları (varsa). Sağlayıcı yoksa boş dizi
   * (hata değil). Platform bypass okuması → audit'e yazılır (§1.3 disiplini).
   */
  async firmaModulKpi(
    tenantId: string,
    modulId: string,
    actorUserId: string | null,
  ): Promise<ModulRaporKpi[]> {
    await this.assertFirmaVeModulVar(tenantId, modulId);

    const saglayici = this.kpiSaglayicilar.find((s) => s.modulId === modulId);
    if (!saglayici) return [];

    const kpiler = await saglayici.firmaKpi(tenantId);

    await this.audit.log({
      action: "core.firma.modul_rapor_goruntule",
      resourceType: "tenant_module",
      resourceId: `${tenantId}:${modulId}`,
      actorUserId,
      tenantId: null,
      isRlsBypass: true,
    });

    return kpiler;
  }
}
