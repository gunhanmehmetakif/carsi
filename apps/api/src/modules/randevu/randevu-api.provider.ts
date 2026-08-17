/**
 * RandevuApiProvider — Randevu modülünün dış API sağlayıcısı (MODULE-STANDARD
 * §1.19 "Modül Dış API'leri"). İnce bir uyarlayıcı; tüm iş mantığını
 * `RandevuService`'in test edilmiş `apiKey*` / `n8nKey*` metotlarına delege eder.
 *
 * Randevu'nun İKİ dış API'si var (manifest `firmaModulApiler`):
 *   - "public" → Public Randevu API (web formu; API-key + Turnstile + Origin — R4).
 *   - "n8n"    → n8n Otomasyon API (WhatsApp; API-key + yetkili-telefon — prd-randevu-n8n.md).
 *
 * `apiId` ile dallanır. `maskeliAnahtar` her zaman null — tabloda maskeli kopya
 * yok (yalnız hash); ham anahtar yalnız `uret`/`yenile` dönüşünde bir kez görünür.
 * `originlerGuncelle` yalnız "public" için geçerlidir (n8n `originDestekli:false`).
 */
import { Injectable } from "@nestjs/common";
import type { ModulApiKeyDurum, ModulApiProvider } from "@kodbox/module-contract";
import { RandevuService } from "./randevu.service";

@Injectable()
export class RandevuApiProvider implements ModulApiProvider {
  readonly modulId = "randevu";

  constructor(private readonly randevuService: RandevuService) {}

  async durum(tenantId: string, apiId: string): Promise<ModulApiKeyDurum> {
    if (apiId === "n8n") {
      const sonuc = await this.randevuService.n8nKeyDurumGetir(tenantId);
      if (sonuc.durum === "yok") return { apiId: "n8n", durum: "yok" };
      return {
        apiId: "n8n",
        durum: sonuc.durum,
        maskeliAnahtar: null,
        createdAt: sonuc.createdAt?.toISOString() ?? null,
        revokedAt: sonuc.revokedAt?.toISOString() ?? null,
      };
    }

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
    apiId: string,
    actor: { userId: string },
    ip: string | null,
  ): Promise<{ apiKey: string }> {
    if (apiId === "n8n") return this.randevuService.n8nKeyUret(tenantId, actor, ip);
    return this.randevuService.apiKeyUret(tenantId, actor, ip);
  }

  async yenile(
    tenantId: string,
    apiId: string,
    actor: { userId: string },
    ip: string | null,
  ): Promise<{ apiKey: string }> {
    if (apiId === "n8n") return this.randevuService.n8nKeyYenile(tenantId, actor, ip);
    return this.randevuService.apiKeyYenile(tenantId, actor, ip);
  }

  async iptal(tenantId: string, apiId: string, actor: { userId: string }, ip: string | null): Promise<void> {
    if (apiId === "n8n") {
      await this.randevuService.n8nKeyIptal(tenantId, actor, ip);
      return;
    }
    await this.randevuService.apiKeyIptal(tenantId, actor, ip);
  }

  async originlerGuncelle(
    tenantId: string,
    apiId: string,
    izinliOriginler: string[],
    actor: { userId: string },
    ip: string | null,
  ): Promise<void> {
    // n8n `originDestekli:false` — jenerik UI origin editörünü göstermez; yine de
    // savunma amaçlı sunucuda reddedilir (IP allowlist ayrı bir modeldir, §2.1).
    if (apiId === "n8n") {
      throw new Error("n8n API origin allowlist desteklemez");
    }
    await this.randevuService.apiKeyOriginlerGuncelle(tenantId, izinliOriginler, actor, ip);
  }
}
