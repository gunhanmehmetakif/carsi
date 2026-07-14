/**
 * QrNabizProvider — QR Menü modülünün TENANT (firma paneli) nabzı
 * (MODULE-STANDARD.md §1.18). `/qr-menu` hub sayfasını besler.
 *
 * `QrOzetProvider` (§1.14, platform geneli) ve `QrRaporProvider` (§1.16,
 * firma-KPI ama super_admin ekranı) ile aynı metrikleri sayar — ama KRİTİK farkla:
 * bu, kullanıcının kendi paneli olduğu için `prisma.forTenant()` (RLS'li istemci)
 * kullanır. `prisma.admin` (RLS bypass) bu yolda YASAKTIR — izolasyon veritabanı
 * katmanında zorlanır, servis filtresine güvenilmez (kuşak + kemer, §1.3).
 */
import { Injectable } from "@nestjs/common";
import type { ModulNabizDto, ModulNabizProvider } from "@kodbox/module-contract";
import { PrismaService } from "../../core/prisma/prisma.service";

@Injectable()
export class QrNabizProvider implements ModulNabizProvider {
  readonly modulId = "qr";

  constructor(private readonly prisma: PrismaService) {}

  async nabiz(tenantId: string): Promise<ModulNabizDto> {
    const db = this.prisma.forTenant(tenantId); // RLS'li — prisma.admin DEĞİL

    const gununBasi = new Date();
    gununBasi.setHours(0, 0, 0, 0);

    // RLS zaten tenant'a kısıtlıyor; `where`'de tenantId tekrarına gerek yok.
    const [kategori, urun, masa, bugunkuCagri] = await Promise.all([
      db.qrKategori.count({ where: { deletedAt: null } }),
      db.qrUrun.count({ where: { deletedAt: null } }),
      db.qrMasa.count({ where: { deletedAt: null } }),
      db.qrGarsonCagri.count({ where: { createdAt: { gte: gununBasi } } }),
    ]);

    return {
      istatistikler: [
        {
          etiket: "Kategori",
          deger: kategori,
          ikon: "tag",
          capability: "qr.kategori.yonet",
        },
        {
          etiket: "Ürün",
          deger: urun,
          ikon: "shopping-bag",
          capability: "qr.urun.*",
        },
        {
          etiket: "Aktif Masa",
          deger: masa,
          ikon: "layout-grid",
          capability: "qr.masa.yonet",
        },
        {
          etiket: "Bugün Garson Çağrısı",
          deger: bugunkuCagri,
          ikon: "bell",
          // İç-özellik kapalıysa bu kart hiç render edilmez (§1.4 üç katmanlı gizleme).
          icOzellik: "qr.garson_cagri.*",
          sinyal: bugunkuCagri > 0 ? "uyari" : "notr",
        },
      ],
    };
  }
}
