"use client";

/**
 * /sifre-sifirla/[token] — Şifre sıfırlama (FRONTEND.md §6.A.3).
 * - Yeni şifre + tekrar (zod: min 10, harf + rakam)
 * - authApi.reset() → başarı: /giris + toast
 * - Geçersiz/süresi dolmuş token → hata kartı + "Yeni link iste"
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
import { authApi } from "@/lib/api/endpoints";
import { ApiRequestError } from "@/lib/api/client";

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

export default function SifreSifirlaPage({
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
      await authApi.reset({ token, yeniSifre: values.yeniSifre });
      toast.success("Şifre güncellendi", {
        description: "Yeni şifrenizle giriş yapabilirsiniz.",
      });
      router.replace("/giris");
    } catch (err: unknown) {
      if (err instanceof ApiRequestError) {
        // Token geçersiz/süresi dolmuş (VALIDATION kodu + token alanı hatası)
        if (
          err.body.code === "VALIDATION" ||
          err.body.code === "NOT_FOUND"
        ) {
          setTokenGecersiz(true);
          return;
        }
      }
      // Diğer hatalar toast olarak gösterilir
      toast.error("Şifre güncellenemedi", {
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
              Bu şifre sıfırlama bağlantısı geçersiz veya süresi dolmuş.
              Tek kullanımlık bağlantılar 1 saat geçerlidir.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Link href="/sifremi-unuttum">
            <Button variant="primary" className="w-full">
              Yeni bağlantı iste
            </Button>
          </Link>
          <Link
            href="/giris"
            className="text-center text-sm text-core-muted hover:text-core-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40 rounded-sm"
          >
            Giriş sayfasına dön
          </Link>
        </div>
      </div>
    );
  }

  // ── Form ekranı ───────────────────────────────────────────────────────────

  return (
    <div className="space-y-4">
      {/* Başlık */}
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-core-fg">
          Yeni şifre belirle
        </h1>
        <p className="mt-1 text-sm text-core-muted">
          Hesabınız için güçlü bir şifre seçin.
        </p>
      </div>

      {/* Form */}
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-3"
          aria-label="Şifre belirleme formu"
          noValidate
        >
          {/* Yeni şifre */}
          <FormField
            control={form.control}
            name="yeniSifre"
            render={({ field }) => (
              <FormItem>
                <FormLabel>
                  Yeni şifre{" "}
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
            {isSubmitting ? "Güncelleniyor…" : "Şifreyi güncelle"}
          </Button>
        </form>
      </Form>
    </div>
  );
}
