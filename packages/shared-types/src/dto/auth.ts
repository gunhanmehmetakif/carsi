/**
 * Auth DTO sözleşmesi — BACKEND.md §5.5 (Auth & hesap).
 * Endpoints: login, refresh, logout, forgot, reset, setup.
 */
import type { UserRol } from "../enums.js";

/** POST /auth/login (herkes; rate-limit + kilit). */
export interface LoginRequestDto {
  eposta: string;
  sifre: string;
  /** "Beni hatırla" — refresh ömrü davranışı (opsiyonel). */
  beniHatirla?: boolean;
}

/** Token sahibinin kimlik özeti (capability TOKEN'a gömülmez — prd.md). */
export interface AuthKullaniciDto {
  id: string;
  ad: string;
  eposta: string;
  rol: UserRol;
  tenantId: string | null;
}

/** Login başarı yanıtı. Access bellekte; refresh httpOnly cookie ile gelir. */
export interface LoginResponseDto {
  accessToken: string;
  kullanici: AuthKullaniciDto;
}

/** POST /auth/refresh (cookie) → yeni access (rotating refresh cookie set edilir). */
export interface RefreshResponseDto {
  accessToken: string;
}

/** POST /auth/forgot (herkes; enumeration koruması → her zaman aynı yanıt). */
export interface ForgotRequestDto {
  eposta: string;
}

/** POST /auth/reset (sıfırlama token'ı). */
export interface ResetRequestDto {
  token: string;
  yeniSifre: string;
}

/** POST /auth/setup (davet/kurulum token'ı → ilk şifre). */
export interface SetupRequestDto {
  token: string;
  yeniSifre: string;
}

/** Tek kullanımlık + süreli token doğrulama özeti (kurulum/sıfırlama ekranı için). */
export interface TokenDogrulamaDto {
  gecerli: boolean;
  /** Kurulum ekranında salt-okunur gösterilir. */
  eposta?: string;
  /** Kurulum bağlamında karşılama için firma adı. */
  firmaAdi?: string;
}
