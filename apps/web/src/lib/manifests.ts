/**
 * Frontend modül manifesti toplayıcısı (FRONTEND.md §3.1, BUILD-CONTRACT §6).
 *
 * Sidebar.tsx ve route guard'ları bu diziyi kullanarak:
 *   - Sidebar'a modül menü öğesi ekler (entitlement∩grant filtrelemesi Sidebar'da)
 *   - Route erişimini yönlendirir (Faz 1+ layout guard)
 *
 * Yeni modül eklenmesinde: kendi manifest'ini yazar, buraya import eder.
 * Bu dosyaya dokunmak yerine, modül kendi dizininde manifest.ts oluşturur
 * ve buradaki diziye eklenir.
 */
import type { ModuleManifest } from '@kodbox/module-contract';
import { qrMenuManifest } from '@/modules/qr-menu/manifest';
import { duyuruManifest } from '@/modules/duyuru/manifest';
import { musteriBulmaManifest } from '@/modules/musteri-bulma/manifest';
import { randevuManifest } from '@/modules/randevu/manifest';

export const moduleManifests: ModuleManifest[] = [
  qrMenuManifest,
  duyuruManifest,
  musteriBulmaManifest,
  randevuManifest,
];

/**
 * Hub invariant'ı (MODULE-STANDARD §1.18) — API'deki `ModulesRegistryService.
 * validateManifests()` ile AYNI kural, burada da zorlanır.
 *
 * Manifest iki yerde yaşıyor (API + web) ve elle senkron tutuluyor. Web kopyası
 * saparsa hata sessizdir: `nav-groups.ts` `anaSayfa` yoksa ilk sayfaya düşer ve
 * kimse fark etmez. Bunu dev/test'te boot'ta patlatarak yakalarız — prod bundle'ında
 * çalışmaz (kullanıcıya beyaz ekran göstermek, yanlış linkten daha kötüdür; API zaten
 * kendi boot'unda fail-fast doğruluyor).
 */
if (process.env.NODE_ENV !== 'production') {
  for (const m of moduleManifests) {
    const { tip, anaSayfa, sayfalar } = m.sidebar;

    if (tip === 'grup' && !anaSayfa) {
      throw new Error(
        `Modül "${m.id}": sidebar.tip="grup" ama sidebar.anaSayfa tanımlı değil. ` +
          `Grup modüllerin ana sayfası (hub) zorunludur (MODULE-STANDARD §1.18).`,
      );
    }

    if (anaSayfa && sayfalar.some((s) => s.yol === anaSayfa)) {
      throw new Error(
        `Modül "${m.id}": sidebar.anaSayfa ("${anaSayfa}") aynı zamanda sayfalar[] ` +
          `içinde de listelenmiş. Hub sidebar'da grup başlığının kendisidir; alt ` +
          `satır olarak tekrarlanamaz (MODULE-STANDARD §1.18).`,
      );
    }
  }
}
