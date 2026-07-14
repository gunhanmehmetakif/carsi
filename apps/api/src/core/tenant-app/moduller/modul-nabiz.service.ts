/**
 * ModulNabizService — kayıtlı `ModulNabizProvider`leri toplar ve modül id'sine
 * göre çağırır (MODULE-STANDARD.md §1.18 "Modül Ana Sayfası (Hub) & Nabız").
 *
 * `ModulOzetService`in (§1.14, platform) tenant ikizi. İki kritik farkı vardır:
 *
 *   1. **RLS bypass YOK.** Sağlayıcılar `prisma.forCurrentTenant()` (RLS'li
 *      istemci) kullanır; `prisma.admin` bu yolda YASAKTIR. Kullanıcı yalnız
 *      kendi firmasının verisini görür — izolasyon veritabanı katmanında zorlanır.
 *   2. **Audit'e yazılmaz.** §1.14/§1.16'daki loglama zorunluluğu RLS bypass'tan
 *      doğuyordu (§1.3 — "bypass yalnız loglu bağlamda"). Burada bypass yok;
 *      bu, `GET /qr/urunler` gibi sıradan bir tenant okumasıdır ve §1.7 yalnız
 *      yazma + hassas erişimi loglatır. Aksi halde her sidebar tıklaması
 *      audit_log'a satır atardı.
 *
 * Yetki: modül-seviyesi kaba kapı (`AbilityService.hasModul`) — yetkisiz ise 403
 * (fail-closed, §1.4: son söz API'nin). Kart bazlı ince gizleme istemcide.
 */
import { Inject, Injectable } from "@nestjs/common";
import type { ModulNabizDto, ModulNabizProvider } from "@kodbox/module-contract";
import { AbilityService } from "../../../common/ability.service";
import { forbidden } from "../../../common/errors";
import type { CurrentUser } from "../../../common/decorators/current-user.decorator";
import { MODUL_NABIZ_PROVIDERS } from "./moduller.tokens";

/** Sağlayıcısı olmayan modül → boş nabız (hata değil; §1.14 deseni). */
const BOS_NABIZ: ModulNabizDto = { istatistikler: [], sonHareketler: [] };

@Injectable()
export class ModulNabizService {
  constructor(
    @Inject(MODUL_NABIZ_PROVIDERS)
    private readonly saglayicilar: ModulNabizProvider[],
    private readonly ability: AbilityService,
  ) {}

  async getNabiz(modulId: string, user: CurrentUser): Promise<ModulNabizDto> {
    // Kaba kapı: kullanıcı bu modülü hiç görebiliyor mu? (Entitlement ∩ Grant)
    const erisim = await this.ability.hasModul(user, modulId);
    if (!erisim) {
      throw forbidden("Bu modüle erişim yetkiniz yok.");
    }

    const saglayici = this.saglayicilar.find((s) => s.modulId === modulId);
    // Henüz nabız sağlamayan modül: boş dön → UI EmptyState gösterir (hata değil).
    if (!saglayici) return BOS_NABIZ;

    // tenantId, hasModul() içinde zaten doğrulandı (platform_admin hariç, o da
    // bu tenant yüzeyine düşmez); yine de kuşak+kemer:
    if (!user.tenantId) {
      throw forbidden("Firma bağlamı yok.");
    }

    return saglayici.nabiz(user.tenantId);
  }
}
