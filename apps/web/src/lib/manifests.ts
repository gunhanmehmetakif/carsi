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

export const moduleManifests: ModuleManifest[] = [
  qrMenuManifest,
  duyuruManifest,
  musteriBulmaManifest,
];
