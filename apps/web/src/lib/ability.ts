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
 */
import { anyMatch } from '@kodbox/capability';
import { useAuthStore } from './store';

export interface AbilityHandle {
  /** Verilen capability'e sahip mi? Joker ("qr.urun.*") desteklenir. */
  can(cap: string): boolean;
}

export function useAbility(): AbilityHandle {
  const abilities = useAuthStore((s) => s.abilities);

  return {
    can(cap: string): boolean {
      if (abilities.includes('*')) return true;
      return anyMatch(abilities, cap);
    },
  };
}
