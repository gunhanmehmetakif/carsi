/**
 * Bildirim önem → DESIGN.md renk token eşlemesi.
 *
 * DESIGN.md'de ayrı bir "info" rengi tanımlı DEĞİL — toast şeridi kuralı (§8.9:
 * "sol 4px durum şeridi success/warn/danger/info=accent") info için `--core-accent`
 * kullanır. Bu yüzden: info → accent, uyari → warn, kritik → danger. Yeni bir
 * renk/token İCAT EDİLMEDİ; yalnızca mevcut core token'lar arasında eşleme.
 */
import type { BildirimOnem } from './types';

export interface OnemRenkSinifi {
  /** Nokta/ikon zemin rengi (bg-*) */
  dot: string;
  /** Metin/ikon rengi (text-*) */
  text: string;
  /** Yumuşak zemin (soft) — rozet/arkaplan için */
  soft: string;
}

const ONEM_RENK: Record<BildirimOnem, OnemRenkSinifi> = {
  info: {
    dot: 'bg-core-accent',
    text: 'text-core-accent',
    soft: 'bg-core-accent-soft',
  },
  uyari: {
    dot: 'bg-core-warn',
    text: 'text-core-warn',
    soft: 'bg-core-warn-soft',
  },
  kritik: {
    dot: 'bg-core-danger',
    text: 'text-core-danger',
    soft: 'bg-core-danger-soft',
  },
};

export function onemRengi(onem: BildirimOnem): OnemRenkSinifi {
  return ONEM_RENK[onem] ?? ONEM_RENK.info;
}

/** onem → sonner toast tipi (toast.info/warning/error — mevcut proje deseni). */
export function onemToastTuru(onem: BildirimOnem): 'info' | 'warning' | 'error' {
  if (onem === 'kritik') return 'error';
  if (onem === 'uyari') return 'warning';
  return 'info';
}
