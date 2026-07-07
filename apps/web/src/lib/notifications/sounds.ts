'use client';

import { sesleriIsit } from './konusma';

/**
 * Bildirim sesi registry + player — FRONTEND.md §4.11 (kritik düzeltme).
 *
 * Registry: her ses adı → /public/sounds altındaki hazır mp3'e eşlenir. Yeni bir
 * seçenek eklemek (ör. kullanıcı tercihi) tek satır (bu nesneye ekle) — başka
 * hiçbir yeri değiştirmeye gerek yok.
 *
 * Autoplay kilidi: tarayıcı `<audio>`/`AudioContext`'i kullanıcı jesti olmadan
 * çalmaz. Eski `garson-cagri` sayfası her bildirimde YENİ bir `AudioContext`
 * açıp kapatıyordu — unlock durumu hiç kalıcı olmadığı için ses "bazen çalmıyor"
 * bug'ının kökü buydu. Çözüm: TEK bir player örneği, uygulama ömrü boyunca aynı
 * `<audio>` elementlerini + (varsa) tek `AudioContext`'i tutar; ilk kullanıcı
 * etkileşiminde (`pointerdown`/`keydown`, `{ once: true }`) hepsini sessizce
 * play()→pause() ile "unlock" eder. Sonraki tüm `.play()` çağrıları artık
 * unlock edilmiş aynı elementler üzerinden çalışır.
 */

/** Ses adı → dosya yolu. Yeni ses eklemek için buraya tek satır ekle. */
export const SOUND_REGISTRY = {
  bildirim: '/sounds/bildirim.mp3',
  yumusak: '/sounds/yumusak.mp3',
  dikkat: '/sounds/dikkat.mp3',
} as const;

/** Kullanıcıya gösterilecek etiketler — DTO'daki `QR_BILDIRIM_SESLERI` ile aynı anahtarlar. */
export const SOUND_LABELS: Record<SoundKey, string> = {
  bildirim: 'Bildirim',
  yumusak: 'Yumuşak',
  dikkat: 'Dikkat',
};

export type SoundKey = keyof typeof SOUND_REGISTRY;

/** onem → ses eşlemesi (BACKEND.md §5.5 NotifyParams.onem). */
export function onemSesiSec(onem: 'info' | 'uyari' | 'kritik'): SoundKey {
  return onem === 'kritik' ? 'dikkat' : 'bildirim';
}

class NotificationSoundPlayer {
  private unlocked = false;
  private audioCtx: AudioContext | null = null;
  private readonly cache = new Map<SoundKey, HTMLAudioElement>();
  private listenersAttached = false;

  /** İlk kullanıcı etkileşiminde bir kerelik unlock dinleyicileri kurar. */
  attachUnlockListeners(): void {
    if (this.listenersAttached || typeof window === 'undefined') return;
    this.listenersAttached = true;
    const unlock = () => this.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
  }

  /** Her ses elementine bağlı tek seferlik `ended` dinleyicisi (üstüne binmesin diye). */
  private readonly bitisDinleyicileri = new Map<SoundKey, () => void>();

  private getAudio(key: SoundKey): HTMLAudioElement {
    let audio = this.cache.get(key);
    if (!audio) {
      audio = new Audio(SOUND_REGISTRY[key]);
      audio.preload = 'auto';
      this.cache.set(key, audio);
    }
    return audio;
  }

  private unlock(): void {
    if (this.unlocked) return;
    this.unlocked = true;

    // Sesli masa anonsu (speechSynthesis) voices listesini ısıt — ilk çağrıda
    // bazı tarayıcılarda boş dönebiliyor.
    sesleriIsit();

    // AudioContext varsa resume et (bazı tarayıcılarda <audio> unlock'u da bu
    // global jest sınırını paylaşır).
    try {
      const AudioContextCtor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioContextCtor) {
        this.audioCtx = new AudioContextCtor();
        void this.audioCtx.resume();
      }
    } catch {
      // AudioContext desteklenmiyorsa sessizce geç
    }

    // Her kayıtlı sesi sessizce bir kez çalıp durdur — tarayıcı bu elementleri
    // artık "kullanıcı jestiyle başlatıldı" olarak işaretler.
    for (const key of Object.keys(SOUND_REGISTRY) as SoundKey[]) {
      const audio = this.getAudio(key);
      const eskiSesSeviyesi = audio.volume;
      audio.volume = 0;
      audio
        .play()
        .then(() => {
          audio.pause();
          audio.currentTime = 0;
          audio.volume = eskiSesSeviyesi;
        })
        .catch(() => {
          audio.volume = eskiSesSeviyesi;
        });
    }
  }

  /**
   * Belirtilen sesi çal — unlock edilmediyse tarayıcı sessizce engeller (hata
   * fırlatmaz). `onBitince` verilirse ses bitince (veya hiç çalınamazsa hemen)
   * bir kez çağrılır — sesli masa anonsunun çanın ÜSTÜNE binmemesi için kullanılır.
   */
  play(key: SoundKey, onBitince?: () => void): void {
    if (typeof window === 'undefined') {
      onBitince?.();
      return;
    }
    try {
      const audio = this.getAudio(key);

      const eskiDinleyici = this.bitisDinleyicileri.get(key);
      if (eskiDinleyici) audio.removeEventListener('ended', eskiDinleyici);

      if (onBitince) {
        const dinleyici = () => {
          audio.removeEventListener('ended', dinleyici);
          this.bitisDinleyicileri.delete(key);
          onBitince();
        };
        this.bitisDinleyicileri.set(key, dinleyici);
        audio.addEventListener('ended', dinleyici, { once: true });
      }

      audio.currentTime = 0;
      void audio.play().catch(() => {
        // Henüz unlock edilmemiş / kullanıcı sesi kısıtlamış — ses çalmadı,
        // anonsu yine de söyle (kullanıcı beklediği şeyi duysun).
        const dinleyici = this.bitisDinleyicileri.get(key);
        if (dinleyici) {
          audio.removeEventListener('ended', dinleyici);
          this.bitisDinleyicileri.delete(key);
        }
        onBitince?.();
      });
    } catch {
      onBitince?.();
    }
  }
}

let playerSingleton: NotificationSoundPlayer | null = null;

/** Uygulama ömrü boyunca TEK player örneği (unlock durumu kalıcı kalır). */
export function getNotificationSoundPlayer(): NotificationSoundPlayer {
  if (!playerSingleton) playerSingleton = new NotificationSoundPlayer();
  return playerSingleton;
}
