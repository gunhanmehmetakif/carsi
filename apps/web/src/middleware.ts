import { NextResponse, type NextRequest } from "next/server";
import { resolveHost, slugFromGuestPath } from "@/lib/host/resolve";

/**
 * middleware.ts — Host→tenant çözümleme + JWT auth guard + rol soft-redirect
 * (FRONTEND.md §4.1, §4.3; prd.md "Yönlendirme Kuralları").
 *
 * Faz 0 KAPSAMI: yalnız "girişli mi, hangi rol" düzeyinde guard. Ability/capability
 * kontrolü (entitlement ∩ grant) YOK — o Faz 1'de layout guard + API'de.
 *
 * Oturum/rol, Faz 1'de login'in set edeceği çerezlerden okunur:
 *   - kb_refresh : httpOnly refresh varlığı (girişli mi?)
 *   - kb_role    : platform_admin | tenant_admin | tenant_user (soft-redirect için)
 * Faz 0'da bu çerezler henüz yazılmadığından korumalı route'lar /giris'e gider
 * (yapı doğru; davranış login gelince tamamlanır).
 */

const AUTH_PATHS = ["/giris", "/sifremi-unuttum", "/sifre-sifirla", "/kurulum"];

function isAuthPath(pathname: string): boolean {
  return AUTH_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export function middleware(req: NextRequest): NextResponse {
  const { pathname } = req.nextUrl;
  const host = resolveHost(req.headers.get("host"));

  // 1) Misafir yüzey (qr.) — auth aranmaz; firma slug'ı PATH'ten çözülür.
  if (host.kind === "guest") {
    const res = NextResponse.next();
    const slug = slugFromGuestPath(pathname);
    if (slug) res.headers.set("x-kodbox-tenant-slug", slug);
    return res;
  }

  // 2) Apex (tanıtım — ayrı proje). Burada panele yönlendir (placeholder).
  if (host.kind === "apex") {
    return NextResponse.next();
  }

  // 3) Panel (my.) — auth guard.
  const role = req.cookies.get("kb_role")?.value;
  const girisli = Boolean(req.cookies.get("kb_refresh")?.value) && Boolean(role);
  const adminAlani = pathname === "/admin" || pathname.startsWith("/admin/");

  // Auth sayfaları: girişliyse role göre panele gönder; değilse geç.
  if (isAuthPath(pathname)) {
    if (girisli) {
      const url = req.nextUrl.clone();
      url.pathname = role === "platform_admin" ? "/admin" : "/";
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  // Korumalı panel route'u: girişsiz → /giris.
  if (!girisli) {
    const url = req.nextUrl.clone();
    url.pathname = "/giris";
    return NextResponse.redirect(url);
  }

  // Rol soft-redirect (prd.md "Yönlendirme Kuralları").
  if (role === "platform_admin" && !adminAlani) {
    const url = req.nextUrl.clone();
    url.pathname = "/admin";
    return NextResponse.redirect(url);
  }
  if (role !== "platform_admin" && adminAlani) {
    const url = req.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  // Statik dosyalar ve Next iç yolları hariç.
  // Not: `sw.js` (service worker script) ve `sounds/*.mp3` (bildirim sesleri) auth
  // aranmadan servis edilmeli — aksi halde middleware bunları /giris'e yönlendirir ve
  // SW kaydı + bildirim sesi kırılır (Bildirim Çekirdek Servisi).
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sw.js|.*\\.(?:png|svg|jpg|jpeg|gif|webp|ico|webmanifest|mp3|wav|ogg)$).*)",
  ],
};
