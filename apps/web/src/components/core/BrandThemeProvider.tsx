'use client';

/**
 * BrandThemeProvider — misafir yüzeyi için --brand-* token enjeksiyonu
 * (DESIGN.md §9–10; FRONTEND.md §4.3).
 *
 * Firma --brand-primary seçer; sistem otomatik türetir:
 *   - --brand-on-primary   : kontrast ≥4.5:1 için #FFFFFF veya #101316
 *   - --brand-primary-hover: %8 koyulaştırma
 *   - --brand-primary-pressed: %14 koyulaştırma
 *   - --brand-primary-soft : %8 marka + %92 beyaz
 *   - --brand-primary-text-safe: metin için kontrast düzeltilmiş varyant
 *
 * Firma bu hesaplanan değerleri giremez (DESIGN §10.2 koruma mekanizması).
 */
import * as React from 'react';

// ── Renk Yardımcıları ────────────────────────────────────────────────────────

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((c) => Math.min(255, Math.max(0, Math.round(c))).toString(16).padStart(2, '0'))
      .join('')
  );
}

/** WCAG 2.1 relative luminance. */
function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/** Kontrast oranı (büyük olan önce). */
function contrastRatio(L1: number, L2: number): number {
  const [light, dark] = L1 > L2 ? [L1, L2] : [L2, L1];
  return (light + 0.05) / (dark + 0.05);
}

/** --brand-on-primary: siyah veya beyaz (≥4.5:1 garantisi). */
function getOnPrimary(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '#FFFFFF';
  const L = relativeLuminance(...rgb);
  const whiteContrast = contrastRatio(1, L);
  const blackContrast = contrastRatio(0.0, L);
  return whiteContrast >= blackContrast ? '#FFFFFF' : '#101316';
}

/** X% koyulaştır (0.08 = %8 kara karıştır). */
function darken(hex: string, amount: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const [r, g, b] = rgb;
  return rgbToHex(r * (1 - amount), g * (1 - amount), b * (1 - amount));
}

/** %8 marka + %92 beyaz soft zemin. */
function softBlend(hex: string, primaryWeight = 0.08): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  const [r, g, b] = rgb;
  return rgbToHex(
    r * primaryWeight + 255 * (1 - primaryWeight),
    g * primaryWeight + 255 * (1 - primaryWeight),
    b * primaryWeight + 255 * (1 - primaryWeight),
  );
}

/**
 * Metin için kontrast-güvenli varyant: beyaz zemin üzerinde ≥4.5:1 sağlanana
 * kadar adım adım koyulaştırılır.
 */
function textSafeVariant(hex: string): string {
  let current = hex;
  for (let i = 0; i < 20; i++) {
    const rgb = hexToRgb(current);
    if (!rgb) break;
    const L = relativeLuminance(...rgb);
    const ratio = contrastRatio(1, L); // beyaz zemin
    if (ratio >= 4.5) return current;
    current = darken(current, 0.08);
  }
  return current;
}

// ── Brand Token Hesapla ───────────────────────────────────────────────────────

function deriveBrandTokens(primary: string): Record<string, string> {
  return {
    '--brand-primary': primary,
    '--brand-on-primary': getOnPrimary(primary),
    '--brand-primary-hover': darken(primary, 0.08),
    '--brand-primary-pressed': darken(primary, 0.14),
    '--brand-primary-soft': softBlend(primary, 0.08),
    '--brand-primary-text-safe': textSafeVariant(primary),
  };
}

// ── Bileşen ───────────────────────────────────────────────────────────────────

export interface BrandThemeProviderProps {
  /** Firma ana rengi (#RRGGBB). */
  brandPrimary: string;
  /** Opsiyonel ikinci vurgu rengi. */
  brandSecondary?: string;
  /** Firma logo URL (--brand-logo). */
  brandLogo?: string;
  children: React.ReactNode;
}

export function BrandThemeProvider({
  brandPrimary,
  brandSecondary,
  brandLogo,
  children,
}: BrandThemeProviderProps) {
  const tokens = React.useMemo(
    () => deriveBrandTokens(brandPrimary),
    [brandPrimary],
  );

  const style: React.CSSProperties = {
    ...(tokens as React.CSSProperties),
    ...(brandSecondary ? ({ '--brand-secondary': brandSecondary } as React.CSSProperties) : {}),
    ...(brandLogo ? ({ '--brand-logo': `url(${brandLogo})` } as React.CSSProperties) : {}),
  };

  return <div style={style}>{children}</div>;
}
