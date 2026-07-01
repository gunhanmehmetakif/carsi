"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * OtpInput — 6 haneli TOTP girişi (2FA modalı için). Controlled bileşen.
 * value: 6 karakterli string; onChange: (value: string) => void.
 */
export interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  /** Input disabled durumu */
  disabled?: boolean;
  /** Hata durumunda kırmızı border */
  hasError?: boolean;
  className?: string;
}

const HANE_SAYISI = 6;

export function OtpInput({ value, onChange, disabled, hasError, className }: OtpInputProps) {
  const inputRefs = React.useRef<Array<HTMLInputElement | null>>([]);

  // value'yu 6-elemanlı diziye dönüştür
  const haneler = Array.from({ length: HANE_SAYISI }, (_, i) => value[i] ?? "");

  function handleChange(index: number, char: string) {
    // Yalnız rakam
    const temizChar = char.replace(/\D/g, "").slice(-1);
    const yeniHaneler = [...haneler];
    yeniHaneler[index] = temizChar;
    onChange(yeniHaneler.join(""));

    // Bir sonraki kutucuğa geç
    if (temizChar && index < HANE_SAYISI - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace") {
      e.preventDefault();
      if (haneler[index]) {
        // Mevcut kutucuğu sil
        const yeniHaneler = [...haneler];
        yeniHaneler[index] = "";
        onChange(yeniHaneler.join(""));
      } else if (index > 0) {
        // Önceki kutucuğa git ve sil
        const yeniHaneler = [...haneler];
        yeniHaneler[index - 1] = "";
        onChange(yeniHaneler.join(""));
        inputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < HANE_SAYISI - 1) {
      e.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, HANE_SAYISI);
    if (!pasted) return;
    const yeniHaneler = Array.from({ length: HANE_SAYISI }, (_, i) => pasted[i] ?? "");
    onChange(yeniHaneler.join(""));
    // Son dolu kutucuğa odaklan
    const sonIndex = Math.min(pasted.length, HANE_SAYISI - 1);
    inputRefs.current[sonIndex]?.focus();
  }

  return (
    <div
      className={cn("flex items-center gap-2", className)}
      role="group"
      aria-label="Doğrulama kodu"
    >
      {haneler.map((hane, index) => (
        <input
          key={index}
          ref={(el) => { inputRefs.current[index] = el; }}
          type="text"
          inputMode="numeric"
          pattern="\d{1}"
          maxLength={1}
          value={hane}
          disabled={disabled}
          aria-label={`${index + 1}. hane`}
          onChange={(e) => handleChange(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={index === 0 ? handlePaste : undefined}
          onFocus={(e) => e.target.select()}
          className={cn(
            // Boyut — ≥44px dokunma hedefi
            "h-11 w-11 rounded-sm text-center text-base font-mono font-semibold",
            "border bg-core-surface text-core-fg",
            "focus:outline-none focus:ring-2 focus:ring-core-accent/30",
            "disabled:cursor-not-allowed disabled:opacity-45",
            hasError
              ? "border-core-danger bg-core-danger-soft focus:border-core-danger focus:ring-core-danger/20"
              : "border-core-border focus:border-core-accent",
          )}
        />
      ))}
    </div>
  );
}
