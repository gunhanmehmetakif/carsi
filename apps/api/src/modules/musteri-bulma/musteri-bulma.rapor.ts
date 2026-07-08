/**
 * MusteriBulmaRaporProvider — firma-ölçekli domain KPI (MODULE-STANDARD §1.16).
 * `ModulOzetProvider`in firma-ölçekli ikizi. `prisma.admin` ile tenantId'ye
 * filtreli salt-okunur sayımlar; tenant'a özel mutasyon yapılmaz.
 */
import { Injectable } from "@nestjs/common";
import type { ModulRaporProvider, ModulRaporKpi } from "@kodbox/module-contract";
import { PrismaService } from "../../core/prisma/prisma.service";
import { KotaService } from "../../core/kota/kota.service";
import { MODUL_ID, KOTA_KEY } from "./musteri-bulma.service";

@Injectable()
export class MusteriBulmaRaporProvider implements ModulRaporProvider {
  readonly modulId = "musteri_bulma";

  constructor(
    private readonly prisma: PrismaService,
    private readonly kota: KotaService,
  ) {}

  async firmaKpi(tenantId: string): Promise<ModulRaporKpi[]> {
    const ayBaslangic = new Date();
    ayBaslangic.setDate(1);
    ayBaslangic.setHours(0, 0, 0, 0);

    const [buAyArama, toplamLead, hatalıArama, kotaSonuc] = await Promise.all([
      this.prisma.admin.musteriBulmaArama.count({
        where: { tenantId, createdAt: { gte: ayBaslangic }, deletedAt: null },
      }),
      this.prisma.admin.musteriBulmaSonuc.count({ where: { tenantId } }),
      this.prisma.admin.musteriBulmaArama.count({
        where: { tenantId, durum: "hata", createdAt: { gte: ayBaslangic } },
      }),
      this.kota.kotaKontrol(tenantId, MODUL_ID, KOTA_KEY),
    ]);

    const kalan =
      kotaSonuc.limit == null ? "Sınırsız" : Math.max(0, kotaSonuc.limit - kotaSonuc.kullanim);

    return [
      { etiket: "Bu ay arama", deger: buAyArama, ikon: "search" },
      { etiket: "Toplam bulunan lead", deger: toplamLead, ikon: "users" },
      {
        etiket: "Kalan SerpAPI isteği",
        deger: kalan,
        ikon: "gauge",
        sinyal: kotaSonuc.asildi ? "uyari" : "notr",
      },
      {
        etiket: "Bu ay hatalı arama",
        deger: hatalıArama,
        ikon: "alert-triangle",
        sinyal: hatalıArama > 0 ? "uyari" : "notr",
      },
    ];
  }
}
