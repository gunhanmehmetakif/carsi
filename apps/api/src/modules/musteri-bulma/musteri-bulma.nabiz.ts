/**
 * MusteriBulmaNabizProvider — Müşteri Bulma modülünün TENANT (firma paneli) nabzı
 * (MODULE-STANDARD.md §1.18). `/musteri-bulma` hub sayfasını besler.
 *
 * `prisma.forTenant()` (RLS'li istemci) kullanır — `prisma.admin` (bypass) bu
 * yolda YASAKTIR; kullanıcı yalnız kendi firmasının aramalarını görür.
 */
import { Injectable } from "@nestjs/common";
import type { ModulNabizDto, ModulNabizProvider } from "@kodbox/module-contract";
import { PrismaService } from "../../core/prisma/prisma.service";

@Injectable()
export class MusteriBulmaNabizProvider implements ModulNabizProvider {
  readonly modulId = "musteri_bulma";

  constructor(private readonly prisma: PrismaService) {}

  async nabiz(tenantId: string): Promise<ModulNabizDto> {
    const db = this.prisma.forTenant(tenantId); // RLS'li — prisma.admin DEĞİL

    const ayinBasi = new Date();
    ayinBasi.setDate(1);
    ayinBasi.setHours(0, 0, 0, 0);

    // RLS zaten tenant'a kısıtlıyor; `where`'de tenantId tekrarına gerek yok.
    const [toplamArama, buAyArama, calisanArama, toplamSonuc] = await Promise.all([
      db.musteriBulmaArama.count({ where: { deletedAt: null } }),
      db.musteriBulmaArama.count({
        where: { deletedAt: null, createdAt: { gte: ayinBasi } },
      }),
      db.musteriBulmaArama.count({
        where: { deletedAt: null, durum: { in: ["bekliyor", "calisiyor"] } },
      }),
      db.musteriBulmaSonuc.count(),
    ]);

    return {
      istatistikler: [
        {
          etiket: "Toplam Arama",
          deger: toplamArama,
          ikon: "search",
          capability: "musteri_bulma.arama.goruntule",
        },
        {
          etiket: "Bu Ay",
          deger: buAyArama,
          ikon: "calendar",
          capability: "musteri_bulma.arama.goruntule",
        },
        {
          etiket: "Devam Eden",
          deger: calisanArama,
          ikon: "loader",
          capability: "musteri_bulma.arama.goruntule",
          sinyal: calisanArama > 0 ? "uyari" : "notr",
        },
        {
          etiket: "Bulunan Firma",
          deger: toplamSonuc,
          ikon: "building-2",
          capability: "musteri_bulma.arama.goruntule",
        },
      ],
    };
  }
}
