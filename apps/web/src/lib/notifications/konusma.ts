'use client';

/**
 * Sesli masa anonsu — tarayıcının yerleşik `speechSynthesis` (Web Speech API)
 * motoru. Sunucuya istek gitmez, ek maliyet yok, offline çalışır; ses cihazın
 * kendisinde üretilir (kalite cihazın Türkçe sesine bağlıdır).
 *
 * Garson çağrı bildirim sesinin ("çan") ARDINDAN çağrılır — bkz.
 * NotificationProvider.tsx: `sounds.ts`'teki `play(key, onBitince)` ile
 * zincirlenir, anons çanın üstüne binmez.
 */

let sesler: SpeechSynthesisVoice[] = [];
let isindi = false;

function desteklerMi(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

/** Voices listesini ısıtır — bazı tarayıcılarda `getVoices()` ilk çağrıda boş döner. */
export function sesleriIsit(): void {
  if (!desteklerMi() || isindi) return;
  isindi = true;

  const yukle = () => {
    sesler = window.speechSynthesis.getVoices();
  };
  yukle();
  window.speechSynthesis.addEventListener('voiceschanged', yukle);
}

/** Bu cihazda Türkçe seslendirme sesi var mı? */
export function sesVarMi(): boolean {
  if (!desteklerMi()) return false;
  const liste = sesler.length > 0 ? sesler : window.speechSynthesis.getVoices();
  return liste.some((s) => s.lang.toLowerCase().startsWith('tr'));
}

function turkceSesSec(): SpeechSynthesisVoice | undefined {
  const liste = sesler.length > 0 ? sesler : window.speechSynthesis.getVoices();
  return liste.find((s) => s.lang.toLowerCase().startsWith('tr'));
}

/** Verilen metni Türkçe olarak seslendirir. Desteklenmiyorsa sessizce geçer. */
export function masaAnonsuSoyle(metin: string): void {
  if (!desteklerMi()) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(metin);
    utterance.lang = 'tr-TR';
    const ses = turkceSesSec();
    if (ses) utterance.voice = ses;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Sessizce geç — anons kritik bir akış değil.
  }
}
