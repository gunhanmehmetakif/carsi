/**
 * MusteriBulmaOzetProvider — platform (sistem geneli) özeti (MODULE-STANDARD §1.14).
 * Yalnız agrege/salt-okunur; `prisma.admin` (RLS bypass, platform görünümü).
 */
import { Injectable } from "@nestjs/common";
import type { ModulOzetProvider, ModulOzetDto } from "@kodbox/module-contract";
import { PrismaService } from "../../core/prisma/prisma.service";

@Injectable()
export class MusteriBulmaOzetProvider implements ModulOzetProvider {
  readonly modulId = "musteri_bulma";

  constructor(private readonly prisma: PrismaService) {}

  async ozet(): Promise<ModulOzetDto> {
    const gununBasi = new Date();
    gununBasi.setHours(0, 0, 0, 0);

    const [bugunkuArama, toplamArama, toplamLead, acikFirma, sonAramalar] = await Promise.all([
      this.prisma.admin.musteriBulmaArama.count({
        where: { createdAt: { gte: gununBasi }, deletedAt: null },
      }),
      this.prisma.admin.musteriBulmaArama.count({ where: { deletedAt: null } }),
      this.prisma.admin.musteriBulmaSonuc.count(),
      this.prisma.admin.tenantModule.count({
        where: { moduleId: "musteri_bulma", durum: "aktif" },
      }),
      this.prisma.admin.musteriBulmaArama.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: "desc" },
        take: 8,
      }),
    ]);

    const tenantIds = Array.from(new Set(sonAramalar.map((a) => a.tenantId)));
    const tenantlar = tenantIds.length
      ? await this.prisma.admin.tenant.findMany({
          where: { id: { in: tenantIds } },
          select: { id: true, ad: true },
        })
      : [];
    const tenantAdMap = new Map(tenantlar.map((t) => [t.id, t.ad]));

    return {
      istatistikler: [
        { etiket: "Bugünkü arama", deger: bugunkuArama, ikon: "search" },
        { etiket: "Toplam arama", deger: toplamArama, ikon: "list" },
        { etiket: "Toplam bulunan lead", deger: toplamLead, ikon: "users" },
        { etiket: "Modülü açan firma", deger: acikFirma, ikon: "building-2" },
      ],
      sonHareketler: sonAramalar.map((a) => ({
        zaman: a.createdAt.toISOString(),
        baslik: `${a.sektor} — ${a.il}/${a.ilce ?? "il geneli"}`,
        aciklama: `Durum: ${a.durum}${a.sonucSayisi ? ` · ${a.sonucSayisi} sonuç` : ""}`,
        firma: tenantAdMap.get(a.tenantId),
      })),
    };
  }
}
