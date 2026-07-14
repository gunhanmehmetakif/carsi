'use client';

/**
 * useAbility — frontend yetki kancası (FRONTEND.md §4.2, BUILD-CONTRACT §6).
 *
 * Efektif yetkiler (Entitlement ∩ Grant) sunucuda hesaplanır; /me/abilities'ten
 * çekilip Zustand snapshot'ta tutulur.
 *
 * - abilities=['*']  → platform_admin; can() her zaman true
 * - anyMatch(@kodbox/capability) → joker ("qr.urun.*") destekli karşılaştırma
 * - Yetkisiz öğe display:none ile değil, DOM'a hiç basılmayarak gizlenir
 *
 * MODÜL DURUMU (MODULE-STANDARD §1.4): Dondurulmuş modül salt-okunurdur — o modülün
 * YAZMA capability'leri burada da `false` döner, böylece yazma butonu/sayfası hiç
 * basılmaz. Bu bir güvenlik katmanı DEĞİL, tutarlılık katmanıdır: son söz sunucundur
 * (403). Gizli/silindi modüller zaten `abilities` listesine hiç girmez (sunucu düşürür).
 * Okuma/yazma ayrımı `@kodbox/capability`de tek yerde durur → API ile drift olmaz.
 */
import {
  anyMatch,
  visibleFor,
  modulIdOf,
  yazmaCapabilityMi,
} from '@kodbox/capability';
import { useAuthStore } from './store';

export interface AbilityHandle {
  /** Verilen capability'e sahip mi? Joker ("qr.urun.*") desteklenir. */
  can(cap: string): boolean;
  /**
   * Bir menü/kart/sayfa öğesi görünmeli mi? `can`den farkı: manifest'ten gelen
   * değer de joker olabileceği için iki yönlü eşleşme yapar (`visibleFor`).
   */
  gorunur(capOrPattern: string): boolean;
}

/** Dondurulmuş modülün yazma capability'si mi? (→ gizlenir) */
function dondurulmusYazma(dondurulmusModuller: string[], cap: string): boolean {
  return yazmaCapabilityMi(cap) && dondurulmusModuller.includes(modulIdOf(cap));
}

/**
 * Görünürlük kuralı — kanca dışından (saf) kullanım için.
 * `useNavGroups` gibi store'u kendi okuyan yerler bunu çağırır; kural tek yerde kalır.
 */
export function gorunurMu(
  abilities: string[],
  dondurulmusModuller: string[],
  capOrPattern: string,
): boolean {
  if (dondurulmusYazma(dondurulmusModuller, capOrPattern)) return false;
  if (abilities.includes('*')) return true;
  return visibleFor(abilities, capOrPattern);
}

export function useAbility(): AbilityHandle {
  const abilities = useAuthStore((s) => s.abilities);
  const dondurulmusModuller = useAuthStore((s) => s.dondurulmusModuller);

  return {
    can(cap: string): boolean {
      if (dondurulmusYazma(dondurulmusModuller, cap)) return false;
      if (abilities.includes('*')) return true;
      return anyMatch(abilities, cap);
    },

    gorunur(capOrPattern: string): boolean {
      return gorunurMu(abilities, dondurulmusModuller, capOrPattern);
    },
  };
}
