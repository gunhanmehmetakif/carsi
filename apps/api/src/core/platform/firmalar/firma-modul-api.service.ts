/**
 * FirmaModulApiService — modül dış API'leri (MODULE-STANDARD.md §1.19 "Modül
 * Dış API'leri"). `FirmaModulRaporService`'in (§1.16 `ModulRaporProvider`)
 * BİREBİR ikizi: modül manifestinde `firmaModulApiler` (veri) ilan eder + bir
 * `ModulApiProvider` sağlar (§1.19); core bu sözleşme üzerinden jenerik
 * "API'ler" panelini besler — modülü isimle bilmez (`MODUL_API_PROVIDERS`
 * token'ı, cross-module gate deseniyle aynı).
 *
 * **Veri modülde kalır:** core hiçbir API-key/hash/origin verisi TUTMAZ; yalnız
 * ilan (manifest) + canlı durum (provider) birleştirip render eder. Ham anahtar
 * bu katmandan hiç geçmez — provider'ın `uret`/`yenile` dönüşü doğrudan yanıta
 * geçer.
 *
 * **Audit ayrımı (bilinçli — çift kayıt önlenir):**
 * - `apiListesi` SALT-OKUNUR bir `prisma.admin` bypass okumasıdır (provider'lar
 *   tenant'a özel key durumunu core'a açar) → core burada bypass audit'i yazar
 *   (`firmaModulKpi`'deki §1.16 deseniyle birebir aynı: okuma başka hiçbir
 *   yerde loglanmaz, bu yüzden core loglar).
 * - `uret`/`yenile`/`iptal`/`originlerGuncelle` birer YAZMADIR ve modülün kendi
 *   servisi zaten `<modül>.<kaynak>.<aksiyon>` formatında audit yazar
 *   (checklist §2.6'nın var olan genel kuralı — randevu için `randevu.api_key.*`).
 *   Core burada TEKRAR loglamaz; ikinci, daha az detaylı bir kayıt eklemek
 *   gürültüdür, teşhis değeri katmaz.
 */
import { Inject, Injectable } from "@nestjs/common";
import type { ModulApiProvider } from "@kodbox/module-contract";
import { PrismaService } from "../../prisma/prisma.service";
import { AuditService } from "../../../common/audit.service";
import { notFound, validation } from "../../../common/errors";
import { ModulesRegistryService } from "../../modules/modules-registry.service";
import { MODUL_API_PROVIDERS } from "./firmalar.tokens";

@Injectable()
export class FirmaModulApiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly modulesRegistry: ModulesRegistryService,
    @Inject(MODUL_API_PROVIDERS)
    private readonly apiSaglayicilar: ModulApiProvider[],
  ) {}

  /** Firma + modül varlık kontrolü (firma-modul-rapor.service.ts'teki desenle aynı). */
  private async assertFirmaVeModulVar(tenantId: string, modulId: string): Promise<void> {
    const [firma, modul] = await Promise.all([
      this.prisma.admin.tenant.findUnique({ where: { id: tenantId } }),
      this.prisma.admin.module.findUnique({ where: { id: modulId } }),
    ]);
    if (!firma) throw notFound("Firma bulunamadı");
    if (!modul) throw notFound(`Modül bulunamadı: ${modulId}`);
  }

  /** Modülün manifestte ilan ettiği API tanımını bulur (yoksa 404). */
  private apiTanimiGetir(modulId: string, apiId: string) {
    const manifest = this.modulesRegistry.getManifests().find((m) => m.id === modulId);
    if (!manifest) throw notFound(`Modül bulunamadı: ${modulId}`);
    const tanim = (manifest.firmaModulApiler ?? []).find((a) => a.id === apiId);
    if (!tanim) throw notFound(`API bulunamadı: ${modulId}/${apiId}`);
    return tanim;
  }

  /**
   * Modülün provider'ını bulur — yoksa "sağlayıcı tanımlı değil" (manifest
   * ilan etmiş ama kod bağlamamış demektir; bu bir kurulum hatasıdır).
   */
  private providerGetir(modulId: string): ModulApiProvider {
    const provider = this.apiSaglayicilar.find((p) => p.modulId === modulId);
    if (!provider) throw notFound(`Bu modül için API sağlayıcı tanımlı değil: ${modulId}`);
    return provider;
  }

  /**
   * GET .../api — ilan edilen API'ler + canlı durum birleşimi. Modülün dış
   * API'si yoksa (manifestte `firmaModulApiler` yok/boş) boş dizi döner —
   * hata değil (frontend'de sekme hiç gösterilmez). Bypass okuması audit'e
   * yazılır (§1.3 disiplini, `firmaModulKpi` ile aynı desen).
   */
  async apiListesi(tenantId: string, modulId: string, actorUserId: string) {
    await this.assertFirmaVeModulVar(tenantId, modulId);

    const manifest = this.modulesRegistry.getManifests().find((m) => m.id === modulId);
    if (!manifest) throw notFound(`Modül bulunamadı: ${modulId}`);

    const tanimlar = manifest.firmaModulApiler ?? [];
    if (tanimlar.length === 0) return { apiler: [] };

    const provider = this.apiSaglayicilar.find((p) => p.modulId === modulId);

    const apiler = await Promise.all(
      tanimlar.map(async (tanim) => {
        const durum = provider
          ? await provider.durum(tenantId, tanim.id)
          : { apiId: tanim.id, durum: "yok" as const };
        return { ...tanim, ...durum };
      }),
    );

    await this.audit.log({
      action: "core.firma.modul_api.goruntule",
      resourceType: "tenant_module",
      resourceId: `${tenantId}:${modulId}`,
      actorUserId,
      tenantId: null,
      isRlsBypass: true,
    });

    return { apiler };
  }

  /** POST .../api/:apiId/uret — ham anahtar BİR KEZ döner; audit modülde (bkz. dosya başı not). */
  async uret(tenantId: string, modulId: string, apiId: string, actorUserId: string, ip: string | null) {
    await this.assertFirmaVeModulVar(tenantId, modulId);
    this.apiTanimiGetir(modulId, apiId);
    const provider = this.providerGetir(modulId);

    return provider.uret(tenantId, apiId, { userId: actorUserId }, ip);
  }

  /** POST .../api/:apiId/yenile — ham anahtar BİR KEZ döner; audit modülde. */
  async yenile(tenantId: string, modulId: string, apiId: string, actorUserId: string, ip: string | null) {
    await this.assertFirmaVeModulVar(tenantId, modulId);
    this.apiTanimiGetir(modulId, apiId);
    const provider = this.providerGetir(modulId);

    return provider.yenile(tenantId, apiId, { userId: actorUserId }, ip);
  }

  /** DELETE .../api/:apiId — iptal; audit modülde. */
  async iptal(tenantId: string, modulId: string, apiId: string, actorUserId: string, ip: string | null) {
    await this.assertFirmaVeModulVar(tenantId, modulId);
    this.apiTanimiGetir(modulId, apiId);
    const provider = this.providerGetir(modulId);

    await provider.iptal(tenantId, apiId, { userId: actorUserId }, ip);
    return { iptal: true };
  }

  /** PUT .../api/:apiId/originler — yalnız `originDestekli:true` ilan eden API'lerde; audit modülde. */
  async originlerGuncelle(
    tenantId: string,
    modulId: string,
    apiId: string,
    izinliOriginler: string[],
    actorUserId: string,
    ip: string | null,
  ) {
    await this.assertFirmaVeModulVar(tenantId, modulId);
    const tanim = this.apiTanimiGetir(modulId, apiId);
    if (!tanim.originDestekli) {
      throw validation({ originler: "Bu API origin allowlist desteklemiyor." });
    }
    const provider = this.providerGetir(modulId);

    await provider.originlerGuncelle(tenantId, apiId, izinliOriginler, { userId: actorUserId }, ip);
    return provider.durum(tenantId, apiId);
  }
}
