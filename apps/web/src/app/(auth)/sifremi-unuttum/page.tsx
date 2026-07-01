"use client";

/**
 * /sifremi-unuttum — Şifre sıfırlama isteği (FRONTEND.md §6.A.2).
 * - E-posta girişi → authApi.forgot()
 * - HER ZAMAN aynı başarı mesajı (enumeration koruması)
 * - Gönderme sonrası onay ekranı; geri dön linki
 * - Rate-limit desteği
 */

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import Link from "next/link";
import { ArrowLeft, Mail } from "lucide-react";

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
import { authApi } from "@/lib/api/endpoints";
import { ApiRequestError } from "@/lib/api/client";

// ── Zod şeması ────────────────────────────────────────────────────────────────

const schema = z.object({
  eposta: z
    .string()
    .min(1, "E-posta zorunludur")
    .email("Geçerli bir e-posta girin"),
});

type FormValues = z.infer<typeof schema>;

// ── Bileşen ───────────────────────────────────────────────────────────────────

export default function SifremiUnuttumPage() {
  const [gonderildi, setGonderildi] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { eposta: "" },
  });

  const { isSubmitting } = form.formState;

  async function onSubmit(values: FormValues) {
    setRateLimited(false);
    try {
      await authApi.forgot({ eposta: values.eposta });
    } catch (err: unknown) {
      // Rate-limit dışındaki tüm hatalar görmezden gelinir (enumeration koruması).
      if (err instanceof ApiRequestError && err.body.code === "RATE_LIMITED") {
        setRateLimited(true);
        return;
      }
      // Diğer hatalar için de başarı ekranı göster (enumeration koruması).
    }
    // HER ZAMAN aynı başarı mesajı gösterilir.
    setGonderildi(true);
  }

  // ── Başarı / onay ekranı ──────────────────────────────────────────────────

  if (gonderildi) {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-core-success-soft">
          <Mail
            className="h-5 w-5 text-core-success"
            aria-hidden="true"
          />
        </div>
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-core-fg">
            Bağlantı gönderildi
          </h1>
          <p className="mt-2 text-sm text-core-muted">
            Eğer bu e-posta sistemimizde kayıtlıysa, şifre sıfırlama
            bağlantısı gönderilmiştir. Birkaç dakika içinde e-postanızı
            kontrol edin.
          </p>
        </div>
        <Link
          href="/giris"
          className="inline-flex items-center gap-1.5 text-sm text-core-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40 rounded-sm"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Giriş sayfasına dön
        </Link>
      </div>
    );
  }

  // ── Form ekranı ───────────────────────────────────────────────────────────

  return (
    <div className="space-y-4">
      {/* Başlık */}
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-core-fg">
          Şifremi unuttum
        </h1>
        <p className="mt-1 text-sm text-core-muted">
          E-posta adresinizi girin; şifre sıfırlama bağlantısı
          göndereceğiz.
        </p>
      </div>

      {/* Rate-limit uyarısı */}
      {rateLimited && (
        <div
          role="alert"
          aria-live="polite"
          className="rounded-sm border border-core-danger/20 bg-core-danger-soft px-3 py-2 text-sm text-core-danger"
        >
          Çok fazla istek gönderildi. Lütfen bir süre bekleyip tekrar deneyin.
        </div>
      )}

      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-3"
          aria-label="Şifre sıfırlama formu"
          noValidate
        >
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

          <Button
            type="submit"
            className="w-full"
            disabled={isSubmitting}
            aria-busy={isSubmitting}
          >
            {isSubmitting && <Spinner className="mr-1" />}
            {isSubmitting
              ? "Gönderiliyor…"
              : "Sıfırlama bağlantısı gönder"}
          </Button>
        </form>
      </Form>

      {/* Geri dön */}
      <div className="text-center">
        <Link
          href="/giris"
          className="inline-flex items-center gap-1.5 text-sm text-core-muted hover:text-core-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40 rounded-sm"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Giriş sayfasına dön
        </Link>
      </div>
    </div>
  );
}
