"use client";

/**
 * /ayarlar/guvenlik — Şifre değiştir (FRONTEND.md §6.C.5).
 * meApi.changeSifre. Hesap kabuğundaki güvenlik sayfasıyla örtüşür;
 * bu sayfa firma paneli bağlamındadır (tenant_admin).
 */

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation } from "@tanstack/react-query";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { useState } from "react";

import { meApi } from "@/lib/api/endpoints";
import { PageHeader } from "@/components/core/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
} from "@/components/ui/form";
import { Spinner } from "@/components/ui/spinner";

// ── Şema ─────────────────────────────────────────────────────────────────────

const sifreSchema = z
  .object({
    eskiSifre: z.string().min(1, "Mevcut şifre zorunludur"),
    yeniSifre: z
      .string()
      .min(8, "Yeni şifre en az 8 karakter olmalıdır")
      .regex(/[A-Z]/, "En az bir büyük harf içermelidir")
      .regex(/[0-9]/, "En az bir rakam içermelidir"),
    yeniSifreTekrar: z.string().min(1, "Şifre tekrarı zorunludur"),
  })
  .refine((d) => d.yeniSifre === d.yeniSifreTekrar, {
    message: "Şifreler eşleşmiyor",
    path: ["yeniSifreTekrar"],
  });

type SifreForm = z.infer<typeof sifreSchema>;

// ── Şifre input yardımcısı ────────────────────────────────────────────────────

function SifreInput({
  id,
  placeholder,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement> & { id?: string }) {
  const [goster, setGoster] = useState(false);
  return (
    <div className="relative">
      <Input
        id={id}
        type={goster ? "text" : "password"}
        placeholder={placeholder}
        {...props}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label={goster ? "Şifreyi gizle" : "Şifreyi göster"}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-core-muted hover:text-core-fg"
        onClick={() => setGoster((v) => !v)}
      >
        {goster ? (
          <EyeOff className="h-4 w-4" aria-hidden />
        ) : (
          <Eye className="h-4 w-4" aria-hidden />
        )}
      </button>
    </div>
  );
}

// ── Bileşen ──────────────────────────────────────────────────────────────────

export default function AyarlarGuvenlikPage() {
  const form = useForm<SifreForm>({
    resolver: zodResolver(sifreSchema),
    defaultValues: { eskiSifre: "", yeniSifre: "", yeniSifreTekrar: "" },
  });

  const { mutate: sifreDegistir, isPending } = useMutation({
    mutationFn: meApi.changeSifre,
    onSuccess: () => {
      form.reset();
      toast.success("Şifre başarıyla güncellendi.");
    },
    onError: (err: Error) => {
      const msg = err.message ?? "";
      if (msg.toLowerCase().includes("eski") || msg.toLowerCase().includes("mevcut")) {
        form.setError("eskiSifre", { message: "Mevcut şifre hatalı." });
      } else {
        toast.error("Şifre güncellenemedi", { description: msg });
      }
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Güvenlik"
        aciklama="Hesap şifrenizi buradan değiştirebilirsiniz."
      />

      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle className="text-base">Şifre Değiştir</CardTitle>
          <CardDescription className="text-sm">
            En az 8 karakter, bir büyük harf ve bir rakam içermelidir.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form
              onSubmit={form.handleSubmit((data) =>
                sifreDegistir({
                  eskiSifre: data.eskiSifre,
                  yeniSifre: data.yeniSifre,
                }),
              )}
              className="space-y-4"
            >
              <FormField
                control={form.control}
                name="eskiSifre"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Mevcut Şifre{" "}
                      <span className="text-core-danger">*</span>
                    </FormLabel>
                    <FormControl>
                      <SifreInput
                        placeholder="Mevcut şifreniz"
                        autoComplete="current-password"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="yeniSifre"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Yeni Şifre{" "}
                      <span className="text-core-danger">*</span>
                    </FormLabel>
                    <FormControl>
                      <SifreInput
                        placeholder="En az 8 karakter"
                        autoComplete="new-password"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="yeniSifreTekrar"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Yeni Şifre (Tekrar){" "}
                      <span className="text-core-danger">*</span>
                    </FormLabel>
                    <FormControl>
                      <SifreInput
                        placeholder="Şifreyi tekrar girin"
                        autoComplete="new-password"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="flex justify-end pt-2">
                <Button type="submit" size="md" disabled={isPending}>
                  {isPending ? (
                    <>
                      <Spinner className="h-4 w-4" />
                      Güncelleniyor…
                    </>
                  ) : (
                    "Şifreyi Güncelle"
                  )}
                </Button>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
