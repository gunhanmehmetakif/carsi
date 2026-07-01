"use client";

/**
 * /giris — Giriş sayfası (FRONTEND.md §6.A.1).
 * - RHF + zod doğrulama
 * - Şifre göster/gizle
 * - Role göre yönlenme: platform_admin→/admin, tenant_*→/
 * - Hata mesajı enumeration-güvenli ("E-posta veya şifre hatalı")
 * - Rate-limit kilidi mesajı (RATE_LIMITED kodu)
 * - Kayıt ol YOK (yönetilen B2B)
 */

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
} from "@/components/ui/form";
import { Spinner } from "@/components/ui/spinner";
import { login } from "@/lib/auth/session";
import { ApiRequestError } from "@/lib/api/client";

// ── Zod şeması ────────────────────────────────────────────────────────────────

const schema = z.object({
  eposta: z
    .string()
    .min(1, "E-posta zorunludur")
    .email("Geçerli bir e-posta girin"),
  sifre: z.string().min(1, "Şifre zorunludur"),
});

type FormValues = z.infer<typeof schema>;

// ── Bileşen ───────────────────────────────────────────────────────────────────

export default function GirisPage() {
  const router = useRouter();
  const [sifreGoster, setSifreGoster] = useState(false);
  const [genelHata, setGenelHata] = useState<string | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { eposta: "", sifre: "" },
  });

  const { isSubmitting } = form.formState;

  async function onSubmit(values: FormValues) {
    setGenelHata(null);
    try {
      const data = await login(values.eposta, values.sifre);
      if (data.kullanici.rol === "platform_admin") {
        router.replace("/admin");
      } else {
        router.replace("/");
      }
    } catch (err: unknown) {
      if (err instanceof ApiRequestError && err.body.code === "RATE_LIMITED") {
        setGenelHata(
          "Çok fazla başarısız deneme. Lütfen bir süre bekleyip tekrar deneyin.",
        );
      } else {
        // Enumeration koruması: her türlü 401/kimlik hatasında aynı mesaj.
        setGenelHata("E-posta veya şifre hatalı.");
      }
    }
  }

  return (
    <div className="space-y-4">
      {/* Başlık */}
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-core-fg">
          Giriş yap
        </h1>
        <p className="mt-1 text-sm text-core-muted">
          Hesabınızla devam edin.
        </p>
      </div>

      {/* Genel hata (enumeration-güvenli) */}
      {genelHata && (
        <div
          role="alert"
          aria-live="polite"
          className="rounded-sm border border-core-danger/20 bg-core-danger-soft px-3 py-2 text-sm text-core-danger"
        >
          {genelHata}
        </div>
      )}

      {/* Form */}
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-3"
          aria-label="Giriş formu"
          noValidate
        >
          {/* E-posta */}
          <FormField
            control={form.control}
            name="eposta"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  E-posta{" "}
                  <span aria-hidden="true" className="text-core-danger">
                    *
                  </span>
                </FormLabel>
                <FormControl>
                  <Input
                    type="email"
                    autoComplete="email"
                    placeholder="ornek@sirket.com"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Şifre */}
          <FormField
            control={form.control}
            name="sifre"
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
                      autoComplete="current-password"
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
                <FormMessage />
              </FormItem>
            )}
          />

          {/* Şifremi unuttum */}
          <div className="flex items-center justify-end">
            <Link
              href="/sifremi-unuttum"
              className="text-sm text-core-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40 rounded-sm"
            >
              Şifremi unuttum?
            </Link>
          </div>

          {/* Giriş butonu */}
          <Button
            type="submit"
            className="w-full"
            disabled={isSubmitting}
            aria-busy={isSubmitting}
          >
            {isSubmitting && <Spinner className="mr-1" />}
            {isSubmitting ? "Giriş yapılıyor…" : "Giriş yap"}
          </Button>
        </form>
      </Form>
    </div>
  );
}
