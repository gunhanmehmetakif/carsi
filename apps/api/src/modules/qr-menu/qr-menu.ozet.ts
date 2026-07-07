/**
 * QrOzetProvider — QR Menü modülünün platform (sistem geneli) özeti
 * (MODULE-STANDARD.md "Modül Özeti" bölümü, cross-module gate deseniyle aynı
 * self-register yaklaşımı).
 *
 * Yalnız agrege/salt-okunur sorgular; `prisma.admin` (RLS bypass, SCHEMA §2.1
 * platform görünümü) ile okunur. Tenant'a özel mutasyon yapılmaz.
 */
import { Injectable } from "@nestjs/common";
import type { ModulOzetProvider, ModulOzetDto } from "@kodbox/module-contract";
import { PrismaService } from "../../core/prisma/prisma.service";

@Injectable()
export class QrOzetProvider implements ModulOzetProvider {
  readonly modulId = "qr";

  constructor(private readonly prisma: PrismaService) {}

  async ozet(): Promise<ModulOzetDto> {
    const gununBasi = new Date();
    gununBasi.setHours(0, 0, 0, 0);

    const [bekleyenCagri, bugunkuCagri, aktifUrun, toplamMasa, acikFirma, sonCagrilar] =
      await Promise.all([
        this.prisma.admin.qrGarsonCagri.count({ where: { durum: "yeni" } }),
        this.prisma.admin.qrGarsonCagri.count({
          where: { createdAt: { gte: gununBasi } },
        }),
        this.prisma.admin.qrUrun.count({ where: { deletedAt: null } }),
        this.prisma.admin.qrMasa.count({ where: { deletedAt: null } }),
        this.prisma.admin.tenantModule.count({
          where: { moduleId: "qr", durum: "aktif" },
        }),
        this.prisma.admin.qrGarsonCagri.findMany({
          orderBy: { createdAt: "desc" },
          take: 8,
          include: { masa: true },
        }),
      ]);

    const tenantIds = Array.from(new Set(sonCagrilar.map((c) => c.tenantId)));
    const tenantlar = tenantIds.length
      ? await this.prisma.admin.tenant.findMany({
          where: { id: { in: tenantIds } },
          select: { id: true, ad: true },
        })
      : [];
    const tenantAdMap = new Map(tenantlar.map((t) => [t.id, t.ad]));

    return {
      istatistikler: [
        {
          etiket: "Bekleyen garson çağrısı",
          deger: bekleyenCagri,
          ikon: "bell-ring",
          sinyal: bekleyenCagri > 0 ? "uyari" : "iyi",
        },
        { etiket: "Bugünkü garson çağrısı", deger: bugunkuCagri, ikon: "bell" },
        { etiket: "Aktif ürün", deger: aktifUrun, ikon: "utensils" },
        { etiket: "Toplam masa", deger: toplamMasa, ikon: "grid-2x2" },
        { etiket: "Modülü açan firma", deger: acikFirma, ikon: "building-2" },
      ],
      sonHareketler: sonCagrilar.map((c) => ({
        zaman: c.createdAt.toISOString(),
        baslik: `${c.masa.ad} garson çağırdı`,
        aciklama: c.durum === "ilgilenildi" ? "İlgilenildi" : "Yeni",
        firma: tenantAdMap.get(c.tenantId),
      })),
    };
  }
}
