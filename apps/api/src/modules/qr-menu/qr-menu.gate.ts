/**
 * QrGate — QR Menü modülünün dışa açılan kapısı (MODULE-STANDARD §3.4).
 *
 * Şu an diğer modüllerin QR verisine doğrudan ihtiyacı yoktur; kapı minimal tutulmuştur.
 * İleride cross-module bağımlılık oluşursa (örn. randevu → QR masa listesi), buraya eklenir.
 *
 * İç detay gizlidir; bu kapı sabit kaldıkça modülün içi serbestçe değişir.
 */
import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../core/prisma/prisma.service";

@Injectable()
export class QrGate {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Bir tenant'ın aktif (silinmemiş) masalarını döndürür.
   * Yalnız id ve masaKodu alanları açığa çıkar.
   */
  async aktivMasalariGetir(
    tenantId: string,
  ): Promise<Array<{ id: string; ad: string; masaKodu: string }>> {
    const db = this.prisma.forTenant(tenantId);
    return db.qrMasa.findMany({
      where: { deletedAt: null },
      select: { id: true, ad: true, masaKodu: true },
      orderBy: { createdAt: "asc" },
    });
  }
}
