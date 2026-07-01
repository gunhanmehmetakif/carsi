/**
 * CopKutusuService — Platform çöp kutusu zenginleştirme katmanı.
 * TrashService.list() çıktısını TrashItemDto formatına dönüştürür:
 *   - ad: firma adı (tur='firma') veya tablo adı (tur='modul_veri')
 *   - kalanGun: purgeAt − şimdi
 * prisma.admin kullanılır (platform genelinde, bypass).
 */
import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { TrashService } from "../../trash/trash.service";
import { CurrentUser } from "../../../common/decorators/current-user.decorator";
import type { FirmaRef, ModulVeriRef, TrashResourceRef } from "../../trash/trash.service";

export interface TrashItemDto {
  id: string;
  tenantId: string | null;
  tur: "firma" | "modul_veri";
  /** Görüntülenecek ad: firma adı veya modül tablosu. */
  ad: string;
  deletedBy: string | null;
  deletedAt: string;
  purgeAt: string;
  kalanGun: number;
}

export interface GeriYukleResponseDto {
  id: string;
  restoredAt: string;
}

@Injectable()
export class CopKutusuService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly trashService: TrashService,
  ) {}

  /**
   * Çöp kutusu listesini döndürür; her kayda görüntülenecek ad ve kalan gün eklenir.
   * Firma adlarını toplu olarak getirir (N+1 önlemi).
   */
  async list(): Promise<TrashItemDto[]> {
    const items = await this.trashService.list();

    // Benzersiz tenant ID'lerini topla (firma kayıtları için ad getirilecek)
    const tenantIdler = new Set<string>();
    for (const item of items) {
      if (item.tur === "firma") {
        const ref = item.resourceRef as unknown as FirmaRef;
        if (ref?.tenantId) tenantIdler.add(ref.tenantId);
      }
      // tenantId kolonundaki değer de olabilir
      if (item.tenantId) tenantIdler.add(item.tenantId);
    }

    // Tenant adlarını toplu getir
    const tenantMap = new Map<string, string>();
    if (tenantIdler.size > 0) {
      const tenantlar = await this.prisma.admin.tenant.findMany({
        where: { id: { in: Array.from(tenantIdler) } },
        select: { id: true, ad: true },
      });
      for (const t of tenantlar) {
        tenantMap.set(t.id, t.ad);
      }
    }

    const simdi = Date.now();

    return items.map((item) => {
      const ref = item.resourceRef as unknown as TrashResourceRef;
      let ad = "Bilinmeyen";

      if (item.tur === "firma") {
        const firmaRef = ref as FirmaRef;
        ad = tenantMap.get(firmaRef.tenantId) ?? firmaRef.tenantId;
      } else if (item.tur === "modul_veri") {
        const mvRef = ref as ModulVeriRef;
        ad = mvRef.tablo ?? "Modül Verisi";
      }

      const purgeAtMs = item.purgeAt.getTime();
      const kalanGun = Math.max(0, Math.ceil((purgeAtMs - simdi) / (1000 * 60 * 60 * 24)));

      return {
        id: item.id,
        tenantId: item.tenantId ?? null,
        tur: item.tur as "firma" | "modul_veri",
        ad,
        deletedBy: item.deletedBy ?? null,
        deletedAt: item.deletedAt.toISOString(),
        purgeAt: item.purgeAt.toISOString(),
        kalanGun,
      };
    });
  }

  /**
   * Çöp kutusundan geri yükle.
   * TrashService.restore() iş mantığını uygular, audit log yazar.
   */
  async geriYukle(trashItemId: string, actor: CurrentUser): Promise<GeriYukleResponseDto> {
    await this.trashService.restore(trashItemId, actor);

    // Güncel restored_at değerini DB'den getir
    const item = await this.prisma.admin.trashItem.findUnique({
      where: { id: trashItemId },
      select: { id: true, restoredAt: true },
    });

    return {
      id: trashItemId,
      restoredAt: (item?.restoredAt ?? new Date()).toISOString(),
    };
  }
}
