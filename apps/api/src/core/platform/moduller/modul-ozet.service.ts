/**
 * ModulOzetService — kayıtlı `ModulOzetProvider`leri toplar ve modül id'sine
 * göre çağırır (MODULE-STANDARD.md "Modül Özeti" bölümü).
 *
 * Core hiçbir modülü isimle bilmez; sağlayıcılar `MODUL_OZET_PROVIDERS` token'ı
 * altında (cross-module gate deseniyle aynı yaklaşım — DUYURU_GATE_TOKEN) bir
 * araya toplanır, bu servis yalnız `modulId` eşleşmesiyle doğru sağlayıcıyı seçer.
 *
 * Platform görünümü olduğundan `tenantId: null` + `isRlsBypass: true` ile audit'e
 * yazılır (MODULE-STANDARD §1.3 — bypass yalnız loglu bağlamda).
 */
import { Inject, Injectable } from "@nestjs/common";
import type { ModulOzetDto, ModulOzetProvider } from "@kodbox/module-contract";
import { AuditService } from "../../../common/audit.service";
import { MODUL_OZET_PROVIDERS } from "./moduller.tokens";

const BOS_OZET: ModulOzetDto = { istatistikler: [], sonHareketler: [] };

@Injectable()
export class ModulOzetService {
  constructor(
    @Inject(MODUL_OZET_PROVIDERS)
    private readonly saglayicilar: ModulOzetProvider[],
    private readonly audit: AuditService,
  ) {}

  async getOzet(modulId: string, actorUserId: string | null): Promise<ModulOzetDto> {
    const saglayici = this.saglayicilar.find((s) => s.modulId === modulId);
    if (!saglayici) return BOS_OZET;

    const ozet = await saglayici.ozet();

    await this.audit.log({
      action: "core.modul.ozet_goruntule",
      resourceType: "module",
      resourceId: modulId,
      actorUserId,
      tenantId: null,
      isRlsBypass: true,
    });

    return ozet;
  }
}
