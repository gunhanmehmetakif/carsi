/**
 * QrRaporProvider — QR Menü modülünün firma-ölçekli domain KPI'ları
 * (MODULE-STANDARD.md §1.16 "Modül İşlem Günlüğü & Raporları").
 *
 * `ModulOzetProvider`in (platform geneli) firma-ölçekli ikizi: yalnız bu
 * modülün "güncel durum" göstergelerini (aktif ürün/masa vb.) sağlar. Zaman-
 * bazlı rapor + işlem günlüğü JENERİKTİR (audit_log) — bu sağlayıcı gerekmez.
 *
 * `prisma.admin` (RLS bypass, platform görünümü) ile tenantId'ye filtreli
 * salt-okunur sayımlar; tenant'a özel mutasyon yapılmaz.
 */
import { Injectable } from "@nestjs/common";
import type { ModulRaporProvider, ModulRaporKpi } from "@kodbox/module-contract";
import { PrismaService } from "../../core/prisma/prisma.service";

@Injectable()
export class QrRaporProvider implements ModulRaporProvider {
  readonly modulId = "qr";

  constructor(private readonly prisma: PrismaService) {}

  async firmaKpi(tenantId: string): Promise<ModulRaporKpi[]> {
    const gununBasi = new Date();
    gununBasi.setHours(0, 0, 0, 0);

    const [aktifUrun, toplamMasa, aktifKategori, bugunkuCagri] = await Promise.all([
      this.prisma.admin.qrUrun.count({ where: { tenantId, deletedAt: null } }),
      this.prisma.admin.qrMasa.count({ where: { tenantId, deletedAt: null } }),
      this.prisma.admin.qrKategori.count({ where: { tenantId, deletedAt: null } }),
      this.prisma.admin.qrGarsonCagri.count({
        where: { tenantId, createdAt: { gte: gununBasi } },
      }),
    ]);

    return [
      { etiket: "Aktif ürün", deger: aktifUrun, ikon: "utensils" },
      { etiket: "Aktif kategori", deger: aktifKategori, ikon: "list" },
      { etiket: "Toplam masa", deger: toplamMasa, ikon: "grid-2x2" },
      { etiket: "Bugünkü garson çağrısı", deger: bugunkuCagri, ikon: "bell" },
    ];
  }
}
