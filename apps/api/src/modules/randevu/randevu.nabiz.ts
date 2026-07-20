/**
 * RandevuNabizProvider — Randevu modülünün TENANT (firma paneli) nabzı
 * (MODULE-STANDARD §1.18, §3.4.5). `RandevuNabizProvider` sözleşmesi PRD Not #29
 * ("Hub §1.18 muafiyeti") gereği hâlâ sağlanır — yalnız *sunum* (frontend hub
 * sayfası) jenerik `ModulNabizSayfasi` yerine bespoke bir takvim-workspace'tir;
 * bu sağlayıcı mimari bütünlük için (checklist §2.1) var olmaya devam eder ve
 * jenerik `GET /firma/moduller/randevu/nabiz` ucunu besler. Bespoke hub sayfası
 * asıl verisini daha zengin `/randevu/ozet` ucundan alır (PRD "Frontend Sayfaları").
 *
 * `prisma.forTenant()` (RLS'li) kullanır — `prisma.admin` bu yolda YASAK (§1.18).
 */
import { Injectable } from "@nestjs/common";
import type { ModulNabizDto, ModulNabizProvider } from "@kodbox/module-contract";
import { PrismaService } from "../../core/prisma/prisma.service";
import { dateToTarihString, istanbulSimdi } from "./lib/istanbul-time";

@Injectable()
export class RandevuNabizProvider implements ModulNabizProvider {
  readonly modulId = "randevu";

  constructor(private readonly prisma: PrismaService) {}

  async nabiz(tenantId: string): Promise<ModulNabizDto> {
    const db = this.prisma.forTenant(tenantId); // RLS'li — prisma.admin DEĞİL

    const { yil, ay, gun } = istanbulSimdi();
    const bugunStr = dateToTarihString(new Date(Date.UTC(yil, ay - 1, gun)));
    const ayBasi = new Date(Date.UTC(yil, ay - 1, 1));

    // RLS zaten tenant'a kısıtlıyor; `where`'de tenantId tekrarına gerek yok.
    const [bugunSayisi, bekleyenSayisi, aySayisi] = await Promise.all([
      db.randevu.count({
        where: { randevuTarih: new Date(bugunStr), durum: { in: ["beklemede", "aktif"] }, deletedAt: null },
      }),
      db.randevu.count({ where: { durum: "beklemede", deletedAt: null } }),
      db.randevu.count({
        where: { randevuTarih: { gte: ayBasi }, durum: { in: ["beklemede", "aktif"] }, deletedAt: null },
      }),
    ]);

    return {
      istatistikler: [
        {
          etiket: "Bugün",
          deger: bugunSayisi,
          ikon: "calendar-check",
          capability: "randevu.takvim.goruntule",
        },
        {
          etiket: "Onay Bekleyen",
          deger: bekleyenSayisi,
          ikon: "clock",
          capability: "randevu.takvim.goruntule",
          sinyal: bekleyenSayisi > 0 ? "uyari" : "notr",
        },
        {
          etiket: "Bu Ay",
          deger: aySayisi,
          ikon: "calendar-range",
          capability: "randevu.takvim.goruntule",
        },
      ],
    };
  }
}
