/**
 * KotaService — modül platform ayarları & kota (MODULE-STANDARD §1.17).
 *
 * Efektif limit = min(firma tenant_module.ayarlar[key], platform module.ayarlar[key]),
 * null = sınırsız. Kota limit değerleri, düz ayar değerleriyle AYNI jsonb isim alanında
 * saklanır (§1.15 `urunLimiti` deseniyle birebir — ayrı bir "kotalar" alt-nesnesi yok).
 *
 * Pencere takvim-bazlıdır: "aylik" = bu takvim ayı, "yillik" = bu takvim yılı,
 * "toplam" = penceresiz (tüm zaman). `kaynak: "sayac"` kotalarda kullanım `audit_log`'tan
 * (§1.16 deseni) sayılır; `kaynak: "mevcut"` kotalarda core modülün tablosunu bilmediğinden
 * (§1.6 cross-module gizleme) kullanım modülden `mevcutSayim` callback'iyle alınır.
 *
 * `@Global` — AlertsService gibi modül servislerine import'suz enjekte edilir.
 */
import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { ModulKotaTanimi } from "../modules/registered-modules";
import { PrismaService } from "../prisma/prisma.service";
import { ModulesRegistryService } from "../modules/modules-registry.service";
import { AlertsService } from "../alerts/alerts.service";
import { forbidden } from "../../common/errors";

export interface KotaKontrolSonuc {
  tanim: ModulKotaTanimi;
  /** Efektif limit = min(firma, platform), null = sınırsız. */
  limit: number | null;
  kullanim: number;
  asildi: boolean;
}

/** Platform seviyesi (tüm firmalar toplamı) tek kota görünümü. */
export interface KotaDurumPlatform {
  tanim: ModulKotaTanimi;
  platformLimit: number | null;
  kullanim: number;
}

@Injectable()
export class KotaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly modulesRegistry: ModulesRegistryService,
    private readonly alerts: AlertsService,
  ) {}

  // ---------------------------------------------------------------------------
  // Yardımcılar
  // ---------------------------------------------------------------------------

  private tanimBul(modulId: string, kotaKey: string): ModulKotaTanimi {
    const manifest = this.modulesRegistry.getManifests().find((m) => m.id === modulId);
    const tanim = manifest?.kotaSemasi?.find((k) => k.key === kotaKey);
    if (!tanim) {
      throw new Error(
        `Kota tanımı bulunamadı: ${modulId}.${kotaKey} (manifest kotaSemasi'nda ilan edilmemiş).`,
      );
    }
    return tanim;
  }

  private limitDegerOku(ayarlar: unknown, key: string): number | null {
    const obj = ayarlar as Record<string, unknown> | null | undefined;
    const v = obj?.[key];
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  }

  /** Efektif limit = min(firma, platform); biri yoksa diğeri; ikisi de yoksa sınırsız. */
  private async efektifLimit(
    tenantId: string,
    modulId: string,
    kotaKey: string,
  ): Promise<number | null> {
    const [modul, tenantModule] = await Promise.all([
      this.prisma.admin.module.findUnique({ where: { id: modulId } }),
      this.prisma.admin.tenantModule.findUnique({
        where: { tenantId_moduleId: { tenantId, moduleId: modulId } },
      }),
    ]);
    const platformLimit = this.limitDegerOku(modul?.ayarlar, kotaKey);
    const firmaLimit = this.limitDegerOku(tenantModule?.ayarlar, kotaKey);
    if (platformLimit == null) return firmaLimit;
    if (firmaLimit == null) return platformLimit;
    return Math.min(platformLimit, firmaLimit);
  }

  /** Takvim-bazlı pencere başlangıcı (Postgres tarafında `date_trunc` ile hesaplanır). */
  private pencereBaslangicSql(pencere: ModulKotaTanimi["pencere"]): Prisma.Sql {
    if (pencere === "aylik") return Prisma.sql`date_trunc('month', now())`;
    if (pencere === "yillik") return Prisma.sql`date_trunc('year', now())`;
    return Prisma.sql`'-infinity'::timestamptz`;
  }

  /** `kaynak: "sayac"` kullanımı — audit_log'ta exact `action` sayımı, pencere içi. */
  private async sayacKullanimi(
    tenantId: string | null,
    action: string,
    pencere: ModulKotaTanimi["pencere"],
  ): Promise<number> {
    const baslangic = this.pencereBaslangicSql(pencere);
    const tenantKosulu = tenantId
      ? Prisma.sql`AND tenant_id = ${tenantId}::uuid`
      : Prisma.empty;
    const rows = await this.prisma.admin.$queryRaw<{ adet: number }[]>(Prisma.sql`
      SELECT count(*)::int AS adet
      FROM audit_log
      WHERE action = ${action}
        AND created_at >= ${baslangic}
        ${tenantKosulu}
    `);
    return rows[0]?.adet ?? 0;
  }

  // ---------------------------------------------------------------------------
  // Genel API
  // ---------------------------------------------------------------------------

  /** Bir firma için tek bir kotanın efektif limit + güncel kullanımını hesaplar. */
  async kotaKontrol(
    tenantId: string,
    modulId: string,
    kotaKey: string,
    mevcutSayim?: () => Promise<number>,
  ): Promise<KotaKontrolSonuc> {
    const tanim = this.tanimBul(modulId, kotaKey);
    const limit = await this.efektifLimit(tenantId, modulId, kotaKey);

    let kullanim: number;
    if (tanim.kaynak === "sayac") {
      if (!tanim.action) {
        throw new Error(
          `Kota tanımı '${modulId}.${kotaKey}' kaynak="sayac" ama action tanımlı değil.`,
        );
      }
      kullanim = await this.sayacKullanimi(tenantId, tanim.action, tanim.pencere);
    } else {
      if (!mevcutSayim) {
        throw new Error(
          `Kota tanımı '${modulId}.${kotaKey}' kaynak="mevcut" ama mevcutSayim callback'i verilmedi.`,
        );
      }
      kullanim = await mevcutSayim();
    }

    return { tanim, limit, kullanim, asildi: limit != null && kullanim >= limit };
  }

  /**
   * `kotaKontrol` + aşımda `forbidden` fırlatır + Sistem Uyarıları'na (`AlertsService.raise`)
   * bildirir. `uyariEsigi` aşılan ama limit dolmayan durumda bilgi uyarısı üretir (fırlatmaz).
   * Modül servisleri yazma işleminden ÖNCE bunu çağırır (§1.15 enforcement deseniyle aynı yer).
   */
  async kotaKontrolVeUyar(
    tenantId: string,
    modulId: string,
    kotaKey: string,
    mevcutSayim?: () => Promise<number>,
  ): Promise<void> {
    const { tanim, limit, kullanim, asildi } = await this.kotaKontrol(
      tenantId,
      modulId,
      kotaKey,
      mevcutSayim,
    );
    if (limit == null) return;

    if (asildi) {
      await this.alerts.raise({
        severity: "uyari",
        kaynak: modulId,
        mesaj: `Firma ${tenantId} '${tanim.ad}' kotasını doldurdu (${kullanim}/${limit}).`,
      });
      throw forbidden(
        `${tanim.ad} kotası doldu (${limit}). Limiti platform yöneticisi belirler.`,
      );
    }

    if (tanim.uyariEsigi != null && kullanim / limit >= tanim.uyariEsigi) {
      await this.alerts.raise({
        severity: "info",
        kaynak: modulId,
        mesaj: `Firma ${tenantId} '${tanim.ad}' kotasının %${Math.round(
          (kullanim / limit) * 100,
        )}'ini kullandı (${kullanim}/${limit}).`,
      });
    }
  }

  /**
   * Platform seviyesi görünüm (tüm firmalar toplamı) — modül detay ekranı kota kartları için.
   * `kaynak: "mevcut"` kotalarda sistem geneli toplam sayım YOKTUR (modül-özel veri, core
   * bilmez) → `kullanim` 0 döner, yalnız platform tavanı gösterilir.
   */
  async kotaDurumPlatform(modulId: string): Promise<KotaDurumPlatform[]> {
    const manifest = this.modulesRegistry.getManifests().find((m) => m.id === modulId);
    const kotaSemasi = manifest?.kotaSemasi ?? [];
    if (kotaSemasi.length === 0) return [];

    const modul = await this.prisma.admin.module.findUnique({ where: { id: modulId } });

    return Promise.all(
      kotaSemasi.map(async (tanim): Promise<KotaDurumPlatform> => {
        const platformLimit = this.limitDegerOku(modul?.ayarlar, tanim.key);
        const kullanim =
          tanim.kaynak === "sayac" && tanim.action
            ? await this.sayacKullanimi(null, tanim.action, tanim.pencere)
            : 0;
        return { tanim, platformLimit, kullanim };
      }),
    );
  }
}
