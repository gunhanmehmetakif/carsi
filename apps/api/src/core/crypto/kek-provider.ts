/**
 * kek-provider.ts — KEK (Key Encryption Key) kaynağı — SECURITY.md §13.
 *
 * KEK, envelope encryption'ın en dış katmanıdır: firma DEK'lerini sarar.
 * **KEK asla veritabanında durmaz** — tehdit modelinin ("DB'ye erişen okuyamaz")
 * tamamı buna dayanır. DB dump'ı/yedeği/replica'sı `dek_sifreli`'yi görür ama
 * KEK env'de (ileride KMS'te) olduğu için çözemez.
 *
 * Versiyonlama gün 1'den vardır: KEK rotasyonu = yeni env değişkeni ekle + aktif
 * versiyonu kaydır. Rotasyon YALNIZ `tenant_dek` satırlarını yeniden sarar; PII
 * verisine hiç dokunulmaz (envelope encryption'ın asıl kazancı).
 *
 * ⚠️ KEK KAYBI = TÜM PII'NİN KALICI KAYBI. Yedekleme/kurtarma prosedürü ve
 * zorunlu kurtarma tatbikatı için bkz. SECURITY.md §13.
 */
import { Logger } from "@nestjs/common";

/** DI token'ı — ileride KmsKekProvider ile değiştirilebilir (aynı arayüz). */
export const KEK_PROVIDER = Symbol("KEK_PROVIDER");

export interface KekKaydi {
  kek: Buffer;
  versiyon: number;
}

export interface KekProvider {
  /** Yeni yazımlarda kullanılacak KEK. */
  getAktifKek(): KekKaydi;
  /** Belirli bir sürümdeki KEK (eski DEK'leri çözmek/rotasyon için). */
  getKekByVersiyon(versiyon: number): Buffer;
}

/** 32 byte = 64 hex karakter (AES-256). */
const KEK_HEX_UZUNLUK = 64;
const ENV_ONEKI = "KODBOX_KEK_V";
const ENV_AKTIF = "KODBOX_KEK_AKTIF_VERSIYON";

/**
 * Env tabanlı KEK sağlayıcı.
 *
 * Beklenen değişkenler:
 *   KODBOX_KEK_V1=<64 hex>          (zorunlu — `openssl rand -hex 32`)
 *   KODBOX_KEK_V2=<64 hex>          (rotasyon penceresinde; opsiyonel)
 *   KODBOX_KEK_AKTIF_VERSIYON=1     (opsiyonel — yoksa en yüksek bulunan sürüm)
 */
export class EnvKekProvider implements KekProvider {
  private readonly logger = new Logger(EnvKekProvider.name);
  private readonly kekler = new Map<number, Buffer>();
  private readonly aktifVersiyon: number;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    for (const [anahtar, deger] of Object.entries(env)) {
      if (!anahtar.startsWith(ENV_ONEKI) || !deger) continue;

      const versiyon = Number(anahtar.slice(ENV_ONEKI.length));
      if (!Number.isInteger(versiyon) || versiyon < 1) continue;

      this.kekler.set(versiyon, this.hexToKek(anahtar, deger));
    }

    if (this.kekler.size === 0) {
      // TOTP_ENC_KEY'in "dev'de sıfır anahtara düş" davranışı BİLİNÇLİ OLARAK
      // tekrarlanmıyor: sessizce sıfır anahtar kullanmak, şifreli sanılan veriyi
      // fiilen korumasız bırakır. Dev dahil her ortamda gerçek bir KEK zorunlu.
      throw new Error(
        `Şifreleme anahtarı yok: en az ${ENV_ONEKI}1 tanımlanmalı (64 hex karakter). ` +
          `Üretmek için: openssl rand -hex 32 — bkz. SECURITY.md §13.`,
      );
    }

    const istenen = env[ENV_AKTIF];
    if (istenen) {
      const v = Number(istenen);
      if (!this.kekler.has(v)) {
        throw new Error(
          `${ENV_AKTIF}=${istenen} ama ${ENV_ONEKI}${istenen} tanımlı değil.`,
        );
      }
      this.aktifVersiyon = v;
    } else {
      this.aktifVersiyon = Math.max(...this.kekler.keys());
    }

    this.logger.log(
      `KEK yüklendi — sürümler: [${[...this.kekler.keys()].sort().join(", ")}], aktif: v${this.aktifVersiyon}`,
    );
  }

  getAktifKek(): KekKaydi {
    return { kek: this.kekler.get(this.aktifVersiyon)!, versiyon: this.aktifVersiyon };
  }

  getKekByVersiyon(versiyon: number): Buffer {
    const kek = this.kekler.get(versiyon);
    if (!kek) {
      // Tipik sebep: rotasyon yarım kaldı ve eski KEK env'den erkenden silindi.
      // O DEK'ler artık açılamaz → o firmaların PII'si okunamaz.
      throw new Error(
        `KEK sürüm ${versiyon} yüklü değil (${ENV_ONEKI}${versiyon} eksik). ` +
          `Bu sürümle sarılmış DEK'ler çözülemez — eski KEK, tüm DEK'ler yeniden ` +
          `sarılana kadar env'de KALMALIDIR (SECURITY.md §13).`,
      );
    }
    return kek;
  }

  private hexToKek(anahtar: string, deger: string): Buffer {
    const temiz = deger.trim();
    if (temiz.length !== KEK_HEX_UZUNLUK || !/^[0-9a-fA-F]+$/.test(temiz)) {
      throw new Error(
        `${anahtar} geçersiz: ${KEK_HEX_UZUNLUK} hex karakter olmalı ` +
          `(şu an ${temiz.length}). Üretmek için: openssl rand -hex 32`,
      );
    }
    return Buffer.from(temiz, "hex");
  }
}
