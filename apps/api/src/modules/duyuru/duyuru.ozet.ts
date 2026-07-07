/**
 * DuyuruOzetProvider — Duyuru modülünün platform (sistem geneli) özeti
 * (MODULE-STANDARD.md "Modül Özeti" bölümü).
 *
 * Yalnız agrege/salt-okunur sorgular; `prisma.admin` (RLS bypass, SCHEMA §2.1
 * platform görünümü) ile okunur.
 */
import { Injectable } from "@nestjs/common";
import type { ModulOzetProvider, ModulOzetDto } from "@kodbox/module-contract";
import { PrismaService } from "../../core/prisma/prisma.service";

@Injectable()
export class DuyuruOzetProvider implements ModulOzetProvider {
  readonly modulId = "duyuru";

  constructor(private readonly prisma: PrismaService) {}

  async ozet(): Promise<ModulOzetDto> {
    const [aktifDuyuru, toplamDuyuru, acikFirma, sonDuyurular] = await Promise.all([
      this.prisma.admin.duyuru.count({
        where: { durum: "aktif", deletedAt: null },
      }),
      this.prisma.admin.duyuru.count({ where: { deletedAt: null } }),
      this.prisma.admin.tenantModule.count({
        where: { moduleId: "duyuru", durum: "aktif" },
      }),
      this.prisma.admin.duyuru.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 8,
      }),
    ]);

    const tenantIds = Array.from(new Set(sonDuyurular.map((d) => d.tenantId)));
    const tenantlar = tenantIds.length
      ? await this.prisma.admin.tenant.findMany({
          where: { id: { in: tenantIds } },
          select: { id: true, ad: true },
        })
      : [];
    const tenantAdMap = new Map(tenantlar.map((t) => [t.id, t.ad]));

    return {
      istatistikler: [
        { etiket: "Yayındaki duyuru", deger: aktifDuyuru, ikon: "megaphone" },
        { etiket: "Toplam duyuru", deger: toplamDuyuru, ikon: "list" },
        { etiket: "Modülü açan firma", deger: acikFirma, ikon: "building-2" },
      ],
      sonHareketler: sonDuyurular.map((d) => ({
        zaman: d.createdAt.toISOString(),
        baslik: d.baslik,
        aciklama: d.durum === "aktif" ? "Yayında" : "Taslak",
        firma: tenantAdMap.get(d.tenantId),
      })),
    };
  }
}
