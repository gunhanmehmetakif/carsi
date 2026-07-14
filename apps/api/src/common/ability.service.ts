import { Injectable } from "@nestjs/common";
import { PrismaService } from "../core/prisma/prisma.service";
import {
  can as capCan,
  anyMatch,
  grantsAnyUnder,
  modulIdOf,
  yazmaCapabilityMi,
} from "@kodbox/capability";
import type { CurrentUser } from "./decorators/current-user.decorator";

/**
 * AbilityService — efektif yetki hesaplama motoru (BUILD CONTRACT §2).
 *
 * Efektif yetki = Entitlement ∩ Grant (SCHEMA.md §2.5) — ama yalnız
 * `tenant_user` için. `tenant_admin` bu kesişimden MUAFTIR: firmasının
 * entitlement'larına otomatik sahiptir (grant'a hiç bakılmaz). Bu istisna
 * prd.md'de bilinçli bir karar olarak ilan edilmiştir (2026-07 revizyonu).
 * Yetki token'a gömülmez; her istekte DB'den okunur → anlık geri-alma desteklenir.
 *
 * Rol bazında davranış:
 *   - platform_admin  → getEffectiveCapabilities: ['*'], can: true (DB'ye hiç gitmez)
 *   - tenant_admin    → getEffectiveCapabilities: entitlement'lar aynen,
 *                       can: yalnız entitlement kontrolü (grant'a bakılmaz)
 *   - tenant_user     → entitlement ve grant forCurrentTenant() ile okunur
 *                       (RLS korumalı), @kodbox/capability'nin `can()` ile kesişim
 *
 * ÜÇÜNCÜ KAPI — modül durumu (MODULE-STANDARD §1.4):
 * Entitlement ∩ Grant kesişiminin ÜSTÜNDE, firmanın o modüldeki `tenant_module.durum`u
 * uygulanır. Bu, tüm yetki kontrollerinin tek boğaz noktasıdır — `RequireCapGuard` ve
 * `hasModul` bedavaya kapsanır, endpoint'lere ayrı kontrol serpilmez.
 */
@Injectable()
export class AbilityService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Firmanın modül durumları: moduleId → durum.
   *
   * RLS'li istemci ile okunur (`prisma.admin` DEĞİL): `tenant_module` üzerinde
   * `tenant_isolation` politikası var (0002_rls migration), yani bypass gerekmez →
   * audit yükümlülüğü de doğmaz (§1.3: bypass yalnız loglu bağlamda).
   *
   * SATIR YOK = KISIT YOK: `tenant_module` satırı bulunmayan modül `aktif` sayılır.
   * Asıl kapı entitlement'tır; satırın yokluğu bir kısıtlama beyanı değildir.
   */
  private async modulDurumlari(
    tenantClient: ReturnType<PrismaService["forCurrentTenant"]>,
  ): Promise<Map<string, string>> {
    const satirlar = await tenantClient.tenantModule.findMany({
      select: { moduleId: true, durum: true },
    });
    return new Map(satirlar.map((s) => [s.moduleId, s.durum as string]));
  }

  /**
   * Modül durumu bu capability'e izin veriyor mu?
   *   - gizli / silindi → hiçbir capability geçmez (modül firmaya kapalı)
   *   - donduruldu      → salt-okunur: okuma geçer, yazma reddedilir
   *   - aktif / satır yok → kısıt yok
   */
  private durumIzinVeriyor(
    durumlar: Map<string, string>,
    cap: string,
  ): boolean {
    const durum = durumlar.get(modulIdOf(cap));

    if (durum === "gizli" || durum === "silindi") {
      return false;
    }

    if (durum === "donduruldu") {
      return !yazmaCapabilityMi(cap);
    }

    return true;
  }

  /**
   * Kullanıcının efektif capability listesini döndürür.
   * platform_admin → ['*']; tenant_admin → entitlement'a otomatik eşit;
   * tenant_user → entitlement ∩ grant.
   *
   * Gizli/silindi modüllerin capability'leri listeden DÜŞÜRÜLÜR → `/me/abilities`
   * onları hiç göndermez → sidebar/hub o modülü DOM'a hiç basmaz. Dondurulmuş
   * modülün capability'leri listede KALIR (okuma sayfaları görünmeli); yazma
   * kapısı `can()` içinde tutulur, UI tarafında ise `dondurulmusModuller` ile.
   */
  async getEffectiveCapabilities(user: CurrentUser): Promise<string[]> {
    if (user.role === "platform_admin") {
      return ["*"];
    }

    if (!user.tenantId) {
      return [];
    }

    // forCurrentTenant() AsyncLocalStorage'dan tenant_id okur (middleware set eder)
    const tenantClient = this.prisma.forCurrentTenant();

    if (user.role === "tenant_admin") {
      // Firma admini grant'tan muaf — firmasının tüm entitlement'larına otomatik sahip.
      const [entitlements, durumlar] = await Promise.all([
        tenantClient.entitlement.findMany({ select: { capabilityKey: true } }),
        this.modulDurumlari(tenantClient),
      ]);
      return entitlements
        .map((e) => e.capabilityKey)
        .filter((key) => !this.modulKapali(durumlar, key));
    }

    const [entitlements, grants, durumlar] = await Promise.all([
      tenantClient.entitlement.findMany({
        select: { capabilityKey: true },
      }),
      tenantClient.grant.findMany({
        where: { userId: user.userId },
        select: { capabilityKey: true },
      }),
      this.modulDurumlari(tenantClient),
    ]);

    const entitlementKeys = entitlements.map((e) => e.capabilityKey);
    const grantKeys = grants.map((g) => g.capabilityKey);

    // Entitlement ∩ Grant: grant'lardan yalnızca entitlement'ların kapsadıkları
    return grantKeys
      .filter((gk) => anyMatch(entitlementKeys, gk))
      .filter((gk) => !this.modulKapali(durumlar, gk));
  }

  /** Modül firmaya tamamen kapalı mı (gizli/silindi)? Dondurulmuş modül kapalı DEĞİLDİR. */
  private modulKapali(durumlar: Map<string, string>, cap: string): boolean {
    const durum = durumlar.get(modulIdOf(cap));
    return durum === "gizli" || durum === "silindi";
  }

  /**
   * Kullanıcının belirli bir capability için yetkisi var mı?
   * platform_admin → true (bypass); tenant_admin → yalnız entitlement kontrolü
   * (grant'a bakılmaz); tenant_user → entitlement ∩ grant.
   *
   * Her iki rolde de sonuç, modül durumu kapısından (gizli/silindi → red,
   * donduruldu → yalnız okuma) geçirilir.
   */
  async can(user: CurrentUser, cap: string): Promise<boolean> {
    if (user.role === "platform_admin") {
      return true;
    }

    if (!user.tenantId) {
      return false;
    }

    const tenantClient = this.prisma.forCurrentTenant();

    if (user.role === "tenant_admin") {
      const [entitlements, durumlar] = await Promise.all([
        tenantClient.entitlement.findMany({ select: { capabilityKey: true } }),
        this.modulDurumlari(tenantClient),
      ]);

      if (!this.durumIzinVeriyor(durumlar, cap)) {
        return false;
      }

      return anyMatch(
        entitlements.map((e) => e.capabilityKey),
        cap,
      );
    }

    const [entitlements, grants, durumlar] = await Promise.all([
      tenantClient.entitlement.findMany({
        select: { capabilityKey: true },
      }),
      tenantClient.grant.findMany({
        where: { userId: user.userId },
        select: { capabilityKey: true },
      }),
      this.modulDurumlari(tenantClient),
    ]);

    if (!this.durumIzinVeriyor(durumlar, cap)) {
      return false;
    }

    const entitlementKeys = entitlements.map((e) => e.capabilityKey);
    const grantKeys = grants.map((g) => g.capabilityKey);

    return capCan(entitlementKeys, grantKeys, cap);
  }

  /**
   * Kullanıcının bu modülde HERHANGİ bir efektif yetkisi var mı?
   *
   * Modül ana sayfası (hub) için kaba, modül-seviyesi kapı (MODULE-STANDARD §1.18):
   * "bu modülü hiç görebiliyor mu". Kart bazlı ince gizleme istemcide
   * `visibleFor()` ile yapılır — üç katmanın (UI/route/API) API katmanı burasıdır.
   *
   * Modül durumu kapısı `getEffectiveCapabilities` içinde uygulandığı için burada
   * ayrıca kontrol edilmez: gizli/silindi modülün capability'leri listeye hiç
   * girmez → otomatik `false` (403). Dondurulmuş modülde `true` döner — hub
   * salt-okunur görünmelidir.
   *
   * `grantsAnyUnder` kullanılır çünkü joker YÖN önemlidir: elimizde somut
   * ability'ler var, aradığımız ise `qr.*` gibi bir pattern (bkz. @kodbox/capability).
   */
  async hasModul(user: CurrentUser, modulId: string): Promise<boolean> {
    if (user.role === "platform_admin") {
      return true;
    }

    if (!user.tenantId) {
      return false;
    }

    const efektif = await this.getEffectiveCapabilities(user);
    return grantsAnyUnder(efektif, `${modulId}.*`);
  }

  /**
   * Firmanın DONDURULMUŞ (salt-okunur) modüllerinin id listesi.
   *
   * `/me/abilities` ile istemciye gider: web tarafı bu listeyi kullanarak
   * dondurulmuş modülün YAZMA capability'lerini UI'da gizler (üç katmanlı gizleme
   * §1.4 — sunucu zaten 403 veriyor, bu yalnız butonun hiç basılmaması için).
   *
   * Gizli/silindi modüller bu listede YOKTUR: onların capability'leri zaten
   * `getEffectiveCapabilities`ten düşürüldüğü için UI onları hiç görmez.
   */
  async dondurulmusModuller(user: CurrentUser): Promise<string[]> {
    if (user.role === "platform_admin" || !user.tenantId) {
      return [];
    }

    const durumlar = await this.modulDurumlari(this.prisma.forCurrentTenant());
    return [...durumlar.entries()]
      .filter(([, durum]) => durum === "donduruldu")
      .map(([moduleId]) => moduleId);
  }
}
