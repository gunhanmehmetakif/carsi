/**
 * DuyuruGate — Duyuru modülünün dışa açılan TEK yüzeyi (MODULE-STANDARD §1.6, §3.4).
 *
 * Kural: Başka modüller (örn. QR misafir menüsü) yalnız bu kapıyı çağırır;
 * iç servis/repo detayına BAĞIMLI OLMAZ. Kapı sabit kaldıkça iç implementasyon
 * serbestçe değişebilir.
 *
 * aktifDuyurulariGetir: durum='aktif' ve deleted_at IS NULL koşulunu uygular.
 * Tenant izolasyonu prisma.forTenant(tenantId) ile sağlanır (RLS SET LOCAL).
 */
import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../core/prisma/prisma.service";

export interface AktifDuyuru {
  id: string;
  baslik: string;
  icerik: string | null;
}

@Injectable()
export class DuyuruGate {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Bir firmanın aktif (durum='aktif', silinmemiş) duyurularını döndürür.
   * Oluşturulma tarihine göre en yeniden eskiye sıralı.
   *
   * @param tenantId Firma UUID'si
   * @returns Aktif duyurular listesi
   */
  async aktifDuyurulariGetir(tenantId: string): Promise<AktifDuyuru[]> {
    const client = this.prisma.forTenant(tenantId);
    const rows = await client.duyuru.findMany({
      where: {
        durum: "aktif",
        deletedAt: null,
      },
      select: {
        id: true,
        baslik: true,
        icerik: true,
      },
      orderBy: { createdAt: "desc" },
    });
    return rows;
  }
}
