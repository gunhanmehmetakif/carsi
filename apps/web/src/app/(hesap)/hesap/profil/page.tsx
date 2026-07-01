"use client";

/**
 * /hesap/profil — Ad + profil resmi + e-posta (salt-okunur) (FRONTEND.md §6.F.1).
 * meApi.get / meApi.updateProfil.
 */

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Mail, Lock, User, AlertCircle } from "lucide-react";
import { toast } from "sonner";

import { meApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/query/keys";
import { useAuthStore } from "@/lib/store";
import { PageHeader } from "@/components/core/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
import { Separator } from "@/components/ui/separator";

// ── Şema ─────────────────────────────────────────────────────────────────────

const profilSchema = z.object({
  ad: z
    .string()
    .min(2, "Ad en az 2 karakter olmalıdır")
    .max(100, "Ad en fazla 100 karakter olabilir"),
  profilResimUrl: z
    .string()
    .url("Geçerli bir URL girin")
    .nullable()
    .optional()
    .or(z.literal("")),
});

type ProfilForm = z.infer<typeof profilSchema>;

// ── Yardımcılar ────────────────────────────────────────────────────────────────

function getInitials(ad: string): string {
  return ad
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}

// ── Bileşen ──────────────────────────────────────────────────────────────────

export default function HesapProfilPage() {
  const queryClient = useQueryClient();
  const setAuth = useAuthStore((s) => s.setAuth);
  const currentUser = useAuthStore((s) => s.currentUser);
  const abilities = useAuthStore((s) => s.abilities);

  const {
    data: me,
    isLoading,
    isError,
  } = useQuery({
    queryKey: queryKeys.me(),
    queryFn: meApi.get,
  });

  const form = useForm<ProfilForm>({
    resolver: zodResolver(profilSchema),
    defaultValues: { ad: "", profilResimUrl: "" },
  });

  useEffect(() => {
    if (me) {
      form.reset({
        ad: me.ad,
        profilResimUrl: me.profilResimUrl ?? "",
      });
    }
  }, [me, form]);

  const { mutate: guncelle, isPending } = useMutation({
    mutationFn: meApi.updateProfil,
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.me(), updated);
      // Zustand store'daki ad'ı güncelle
      if (currentUser) {
        setAuth({
          currentUser: { ...currentUser, ad: updated.ad },
          abilities,
        });
      }
      toast.success("Profil güncellendi.");
    },
    onError: (err: Error) => {
      toast.error("Güncellenemedi", { description: err.message });
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-48 rounded-md" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Profil" />
        <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
          <p className="flex items-center gap-2 text-sm text-core-danger">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
            Profil bilgileri yüklenemedi.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader baslik="Profil" aciklama="Ad ve profil resmi ayarları." />

      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle className="text-base">Hesap Bilgileri</CardTitle>
          <CardDescription className="text-sm">
            Adınızı ve profil resminizi güncelleyebilirsiniz. E-posta adresi
            değiştirilemez.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Avatar önizleme */}
          <div className="flex items-center gap-4">
            <Avatar className="h-16 w-16">
              <AvatarImage
                src={me?.profilResimUrl ?? undefined}
                alt={me?.ad ?? ""}
              />
              <AvatarFallback className="text-base font-medium">
                {getInitials(me?.ad ?? "")}
              </AvatarFallback>
            </Avatar>
            <div>
              <p className="font-medium text-core-fg">{me?.ad}</p>
              <p className="text-sm text-core-muted">{me?.eposta}</p>
            </div>
          </div>

          <Separator />

          <Form {...form}>
            <form
              onSubmit={form.handleSubmit((data) =>
                guncelle({
                  ad: data.ad,
                  profilResimUrl: data.profilResimUrl || null,
                }),
              )}
              className="space-y-4"
            >
              {/* Ad */}
              <FormField
                control={form.control}
                name="ad"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Ad Soyad <span className="text-core-danger">*</span>
                    </FormLabel>
                    <FormControl>
                      <div className="relative">
                        <User
                          className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-core-muted"
                          aria-hidden
                        />
                        <Input
                          className="pl-9"
                          placeholder="Adınız soyadınız"
                          {...field}
                        />
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Profil resmi URL */}
              <FormField
                control={form.control}
                name="profilResimUrl"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Profil Resmi URL</FormLabel>
                    <FormControl>
                      <Input
                        type="url"
                        placeholder="https://..."
                        {...field}
                        value={field.value ?? ""}
                      />
                    </FormControl>
                    <FormMessage />
                    <p className="text-xs text-core-muted">
                      Herkese açık bir görsel URL&apos;i.
                    </p>
                  </FormItem>
                )}
              />

              {/* E-posta — salt-okunur */}
              <div className="flex flex-col gap-1.5">
                <Label className="flex items-center gap-1.5 text-core-muted">
                  <Lock className="h-3.5 w-3.5" aria-hidden />
                  E-posta (değiştirilemez)
                </Label>
                <div className="flex items-center gap-2 rounded-sm border border-core-border bg-core-surface-2 px-3 py-2">
                  <Mail
                    className="h-4 w-4 shrink-0 text-core-muted"
                    aria-hidden
                  />
                  <span className="text-sm text-core-muted">{me?.eposta}</span>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" size="md" disabled={isPending}>
                  {isPending ? (
                    <>
                      <Spinner className="h-4 w-4" />
                      Kaydediliyor…
                    </>
                  ) : (
                    "Kaydet"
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
