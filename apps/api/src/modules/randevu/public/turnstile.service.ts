/**
 * TurnstileService — Cloudflare Turnstile siteverify (PRD §Public API Auth zinciri #3).
 *
 * Platform genelinde TEK site/secret çifti kullanılır (PRD Not #5, Mimari #5) — DB'ye
 * hiçbir Turnstile anahtarı girmez, yalnız `TURNSTILE_SECRET_KEY` sunucu env'inde durur.
 *
 * `TURNSTILE_SECRET_KEY` set değilse (henüz sağlanmadı — PRD Not #5): production'da
 * public POST kesin reddedilir (fail-closed); production DIŞINDA (dev/test) bypass
 * edilir + uyarı loglanır — kullanıcı Cloudflare widget'ını kurup secret'ı deploy'da
 * `.env`'e koyunca kod değişmeden gerçek doğrulamaya geçer.
 */
import { Injectable, Logger } from "@nestjs/common";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const SITEVERIFY_TIMEOUT_MS = 5000;

@Injectable()
export class TurnstileService {
  private readonly logger = new Logger(TurnstileService.name);

  /** @returns true → geçerli/bypass; false → reddet (çağıran 403 TURNSTILE_BASARISIZ fırlatır). */
  async dogrula(token: string | undefined, ip: string | null): Promise<boolean> {
    const secret = process.env.TURNSTILE_SECRET_KEY;

    if (!secret) {
      if (process.env.NODE_ENV === "production") {
        this.logger.error("TURNSTILE_SECRET_KEY tanımlı değil — production'da public POST reddedilir.");
        return false;
      }
      this.logger.warn("TURNSTILE_SECRET_KEY tanımlı değil — dev/test modunda Turnstile bypass edildi.");
      return true;
    }

    if (!token) return false;

    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.set("remoteip", ip);

    const controller = new AbortController();
    const zamanAsimi = setTimeout(() => controller.abort(), SITEVERIFY_TIMEOUT_MS);

    try {
      const yanit = await fetch(SITEVERIFY_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
        signal: controller.signal,
      });
      if (!yanit.ok) return false;
      const veri = (await yanit.json()) as {
        success: boolean;
        hostname?: string;
        "error-codes"?: string[];
      };
      if (veri.success !== true) {
        this.logger.warn(
          `Turnstile siteverify reddetti — hostname:${veri.hostname ?? "?"} error-codes:${(veri["error-codes"] ?? []).join(",") || "-"}`,
        );
      }
      return veri.success === true;
    } catch (hata) {
      this.logger.warn(`Turnstile siteverify başarısız: ${(hata as Error).message}`);
      return false;
    } finally {
      clearTimeout(zamanAsimi);
    }
  }
}
