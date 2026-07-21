/**
 * RandevuApiProvider — Randevu modülünün dış API sağlayıcısı (MODULE-STANDARD
 * §1.19 "Modül Dış API'leri"). `RandevuNabizProvider`/`RandevuRaporProvider`
 * ile aynı desen: ince bir uyarlayıcı, tüm iş mantığını `RandevuService`'in
 * R4'te kurulmuş, test edilmiş (161 yeşil test) `apiKey*` metotlarına delege
 * eder — entitlement kapısı (KK#8), 409 aktif-key-var, ham-anahtar-bir-kez,
 * audit hepsi `RandevuService`'te olduğu gibi kalır; burada TEKRARLANMAZ.
 *
 * Randevu'nun yalnız tek bir dış API'si var: "public" (Public Randevu API,
 * API-key + Turnstile ile randevu alma — R4). `maskeliAnahtar` her zaman null
 * döner — `randevu_api_key` tablosunda maskelenmiş kopya tutulmaz (yalnız
 * hash); ham anahtar yalnız `uret`/`yenile` dönüşünde bir kez görünür.
 */
import { Injectable } from "@nestjs/common";
import type { ModulApiKeyDurum, ModulApiProvider } from "@kodbox/module-contract";
import { RandevuService } from "./randevu.service";

@Injectable()
export class RandevuApiProvider implements ModulApiProvider {
  readonly modulId = "randevu";

  constructor(private readonly randevuService: RandevuService) {}

  async durum(tenantId: string, _apiId: string): Promise<ModulApiKeyDurum> {
    const sonuc = await this.randevuService.apiKeyDurumGetir(tenantId);
    if (sonuc.durum === "yok") {
      return { apiId: "public", durum: "yok" };
    }
    return {
      apiId: "public",
      durum: sonuc.durum,
      maskeliAnahtar: null, // tabloda maskeli kopya yok — yalnız hash
      izinliOriginler: sonuc.izinliOriginler,
      createdAt: sonuc.createdAt?.toISOString() ?? null,
      revokedAt: sonuc.revokedAt?.toISOString() ?? null,
    };
  }

  async uret(
    tenantId: string,
    _apiId: string,
    actor: { userId: string },
    ip: string | null,
  ): Promise<{ apiKey: string }> {
    return this.randevuService.apiKeyUret(tenantId, actor, ip);
  }

  async yenile(
    tenantId: string,
    _apiId: string,
    actor: { userId: string },
    ip: string | null,
  ): Promise<{ apiKey: string }> {
    return this.randevuService.apiKeyYenile(tenantId, actor, ip);
  }

  async iptal(tenantId: string, _apiId: string, actor: { userId: string }, ip: string | null): Promise<void> {
    await this.randevuService.apiKeyIptal(tenantId, actor, ip);
  }

  async originlerGuncelle(
    tenantId: string,
    _apiId: string,
    izinliOriginler: string[],
    actor: { userId: string },
    ip: string | null,
  ): Promise<void> {
    await this.randevuService.apiKeyOriginlerGuncelle(tenantId, izinliOriginler, actor, ip);
  }
}
