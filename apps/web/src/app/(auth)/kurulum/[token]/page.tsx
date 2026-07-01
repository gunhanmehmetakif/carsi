"use client";

/**
 * /kurulum/[token] — Davet linkiyle hesap kurulumu (FRONTEND.md §6.A.4).
 * - Karşılama + e-posta (salt-okunur) + şifre + tekrar
 * - authApi.setup() → oto-giriş → role göre yönlenme
 * - Geçersiz token → hata kartı + "Yöneticinizden yeni link isteyin"
 *
 * Not: Token opaque (veritabanında hash'li); backend GET doğrulama endpoint'i
 * yoktur. E-posta, setup başarısı sonrasında dönen yanıttan alınır.
 * Geçersiz token hatası submit sonrasında yakalanır.
 */

import { use, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff, AlertTriangle } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
  FormDescription,
} from "@/components/ui/form";
import { Spinner } from "@/components/ui/spinner";
import { apiFetch, setAccessToken, ApiRequestError } from "@/lib/api/client";
import { useAuthStore } from "@/lib/store";
import type { LoginResponseDto } from "@kodbox/shared-types";
import type { AbilitiesDto } from "@kodbox/shared-types";

// ── Şifre gücü doğrulama ──────────────────────────────────────────────────────

const sifreSemasi = z
  .string()
  .min(10, "Şifre en az 10 karakter olmalıdır")
  .refine(
    (v) => /[a-zA-Z]/.test(v),
    "Şifre en az bir harf içermelidir",
  )
  .refine(
    (v) => /[0-9]/.test(v),
    "Şifre en az bir rakam içermelidir",
  );

const schema = z
  .object({
    yeniSifre: sifreSemasi,
    yeniSifreTekrar: z.string().min(1, "Şifre tekrarı zorunludur"),
  })
  .refine((d) => d.yeniSifre === d.yeniSifreTekrar, {
    message: "Şifreler eşleşmiyor",
    path: ["yeniSifreTekrar"],
  });

type FormValues = z.infer<typeof schema>;

// ── Bileşen ───────────────────────────────────────────────────────────────────

export default function KurulumPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = use(params);
  const router = useRouter();

  const [sifreGoster, setSifreGoster] = useState(false);
  const [sifreTekrarGoster, setSifreTekrarGoster] = useState(false);
  const [tokenGecersiz, setTokenGecersiz] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { yeniSifre: "", yeniSifreTekrar: "" },
  });

  const { isSubmitting } = form.formState;

  async function onSubmit(values: FormValues) {
    setTokenGecersiz(false);
    try {
      // POST /auth/setup → oto-giriş (LoginResponseDto)
      const data = await apiFetch<LoginResponseDto>("/auth/setup", {
        method: "POST",
        body: { token, yeniSifre: values.yeniSifre },
      });

      // Access token store'a ve module değişkenine yaz
      setAccessToken(data.accessToken);

      // Yetenekleri çek
      const abilitiesDto = await apiFetch<AbilitiesDto>("/me/abilities");

      // Auth store güncelle
      useAuthStore.getState().setAuth({
        currentUser: {
          userId: data.kullanici.id,
          tenantId: data.kullanici.tenantId,
          role: data.kullanici.rol,
          ad: data.kullanici.ad,
          eposta: data.kullanici.eposta,
        },
        abilities: abilitiesDto.capabilities,
        accessToken: data.accessToken,
      });

      // kb_role cookie (middleware için)
      if (typeof document !== "undefined") {
        document.cookie = `kb_role=${data.kullanici.rol}; path=/; max-age=604800; SameSite=Lax`;
      }

      toast.success("Hesabınız kuruldu", {
        description: `Hoş geldiniz, ${data.kullanici.ad}!`,
      });

      // Role göre yönlenme
      if (data.kullanici.rol === "platform_admin") {
        router.replace("/admin");
      } else {
        router.replace("/");
      }
    } catch (err: unknown) {
      if (err instanceof ApiRequestError) {
        if (
          err.body.code === "VALIDATION" ||
          err.body.code === "NOT_FOUND"
        ) {
          setTokenGecersiz(true);
          return;
        }
      }
      toast.error("Kurulum tamamlanamadı", {
        description:
          err instanceof ApiRequestError
            ? err.body.message
            : "Beklenmeyen bir hata oluştu. Tekrar deneyin.",
        duration: Infinity,
      });
    }
  }

  // ── Geçersiz token ekranı ─────────────────────────────────────────────────

  if (tokenGecersiz) {
    return (
      <div className="space-y-4">
        <div className="flex flex-col items-center gap-3 py-2 text-center">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-core-danger-soft">
            <AlertTriangle
              className="h-5 w-5 text-core-danger"
              aria-hidden="true"
            />
          </div>
          <div>
            <h1 className="font-display text-xl font-semibold tracking-tight text-core-fg">
              Bağlantı geçersiz
            </h1>
            <p className="mt-1.5 text-sm text-core-muted">
              Bu kurulum bağlantısı geçersiz veya süresi dolmuş. Davet
              bağlantıları tek kullanımlık olup 72 saat geçerlidir.
            </p>
            <p className="mt-1 text-sm text-core-muted">
              Hesap yöneticinizden yeni bir bağlantı isteyin.
            </p>
          </div>
        </div>

        <Link href="/giris">
          <Button variant="secondary" className="w-full">
            Giriş sayfasına dön
          </Button>
        </Link>
      </div>
    );
  }

  // ── Form ekranı ───────────────────────────────────────────────────────────

  return (
    <div className="space-y-4">
      {/* Karşılama */}
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-core-fg">
          Hesabınızı kurun
        </h1>
        <p className="mt-1 text-sm text-core-muted">
          Davet bağlantısıyla şifrenizi belirleyerek hesabınızı
          etkinleştirin.
        </p>
      </div>

      {/* E-posta — salt-okunur gösterim; değer token'a bağlı */}
      <div className="space-y-1.5">
        <label className="text-sm font-medium text-core-fg">E-posta</label>
        <div className="flex h-9 w-full items-center rounded-sm border border-core-border bg-core-surface-2 px-3 text-sm text-core-muted">
          Kurulum bağlantısına bağlı e-posta
        </div>
        <p className="text-xs text-core-muted">
          E-posta adresiniz değiştirilemez
        </p>
      </div>

      {/* Şifre formu */}
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-3"
          aria-label="Hesap kurulum formu"
          noValidate
        >
          {/* Şifre */}
          <FormField
            control={form.control}
            name="yeniSifre"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  Şifre{" "}
                  <span aria-hidden="true" className="text-core-danger">
                    *
                  </span>
                </FormLabel>
                <FormControl>
                  <div className="relative">
                    <Input
                      type={sifreGoster ? "text" : "password"}
                      autoComplete="new-password"
                      className="pr-10"
                      {...field}
                    />
                    <button
                      type="button"
                      onClick={() => setSifreGoster((v) => !v)}
                      aria-label={
                        sifreGoster ? "Şifreyi gizle" : "Şifreyi göster"
                      }
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-core-muted hover:text-core-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40 rounded-r-sm"
                    >
                      {sifreGoster ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </FormControl>
                <FormDescription>
                  En az 10 karakter, harf ve rakam içermeli
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Şifre tekrar */}
          <FormField
            control={form.control}
            name="yeniSifreTekrar"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  Şifre tekrar{" "}
                  <span aria-hidden="true" className="text-core-danger">
                    *
                  </span>
                </FormLabel>
                <FormControl>
                  <div className="relative">
                    <Input
                      type={sifreTekrarGoster ? "text" : "password"}
                      autoComplete="new-password"
                      className="pr-10"
                      {...field}
                    />
                    <button
                      type="button"
                      onClick={() => setSifreTekrarGoster((v) => !v)}
                      aria-label={
                        sifreTekrarGoster ? "Şifreyi gizle" : "Şifreyi göster"
                      }
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-core-muted hover:text-core-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40 rounded-r-sm"
                    >
                      {sifreTekrarGoster ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <Button
            type="submit"
            className="w-full"
            disabled={isSubmitting}
            aria-busy={isSubmitting}
          >
            {isSubmitting && <Spinner className="mr-1" />}
            {isSubmitting ? "Kuruluyor…" : "Hesabı etkinleştir"}
          </Button>
        </form>
      </Form>
    </div>
  );
}
