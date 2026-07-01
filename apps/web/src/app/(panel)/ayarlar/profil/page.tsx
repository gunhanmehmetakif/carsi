"use client";

/**
 * /ayarlar/profil — Firma logosu + adı (FRONTEND.md §6.C.4).
 * tenant_admin: firmaApi.getProfil / PATCH /firma/profil (multipart — gerçek
 * R2 upload, FilesService.uploadPublic; bkz. urunler/page.tsx görsel deseni).
 * Slug salt-okunur (immutable).
 */

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Building2, Lock, Upload, X } from "lucide-react";
import { toast } from "sonner";

import { firmaApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/query/keys";
import { useAuthStore } from "@/lib/store";
import { PageHeader } from "@/components/core/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import type { FirmaProfilDto } from "@kodbox/shared-types";

// ── Şema ─────────────────────────────────────────────────────────────────────

const profilSchema = z.object({
  ad: z
    .string()
    .min(2, "Firma adı en az 2 karakter olmalıdır")
    .max(100, "Firma adı en fazla 100 karakter olabilir"),
});

type ProfilForm = z.infer<typeof profilSchema>;

// ── Firma profili + logo güncelleme (multipart — PATCH /firma/profil) ───────
// FirmaController.guncelleProfil multipart/form-data bekler: `ad` (metin) +
// `logo` (dosya, opsiyonel). Bu yüzden apiFetch (JSON) yerine ham fetch.

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ?? "http://localhost:3001/api/v1";

async function firmaProfilGuncelle(
  ad: string,
  logo: File | null,
): Promise<FirmaProfilDto> {
  const fd = new FormData();
  fd.append("ad", ad);
  if (logo) fd.append("logo", logo);
  const token = useAuthStore.getState().accessToken;
  const res = await fetch(`${API_BASE}/firma/profil`, {
    method: "PATCH",
    body: fd,
    credentials: "include",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json || "error" in json) {
    const msg =
      (json as { error?: { message?: string } } | null)?.error?.message ??
      "Profil güncellenemedi";
    throw new Error(msg);
  }
  return (json as { data: FirmaProfilDto }).data;
}

// ── Bileşen ──────────────────────────────────────────────────────────────────

export default function AyarlarProfilPage() {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.currentUser);
  const isTenantAdmin = currentUser?.role === "tenant_admin";

  // Logo dosya seçimi + önizleme
  const [logoDosya, setLogoDosya] = useState<File | null>(null);
  const [logoOnizleme, setLogoOnizleme] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const {
    data: profil,
    isLoading,
    isError,
  } = useQuery({
    queryKey: queryKeys.firmaProfil(),
    queryFn: firmaApi.getProfil,
    enabled: isTenantAdmin,
  });

  const form = useForm<ProfilForm>({
    resolver: zodResolver(profilSchema),
    defaultValues: { ad: "" },
  });

  // Profil gelince formu doldur
  useEffect(() => {
    if (profil) {
      form.reset({ ad: profil.ad });
      if (!logoDosya) setLogoOnizleme(profil.logoUrl ?? null);
    }
    // logoDosya kasıtlı olarak bağımlılık dışı — kullanıcı seçim yapmışken
    // profil yeniden çekilirse yerel önizleme ezilmesin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profil, form]);

  function resetLogoSecimi() {
    setLogoDosya(null);
    if (logoOnizleme && logoOnizleme.startsWith("blob:")) {
      URL.revokeObjectURL(logoOnizleme);
    }
    setLogoOnizleme(profil?.logoUrl ?? null);
    if (logoInputRef.current) logoInputRef.current.value = "";
  }

  function logoSec(e: ChangeEvent<HTMLInputElement>) {
    const dosya = e.target.files?.[0];
    if (!dosya) return;
    if (dosya.size > 5 * 1024 * 1024) {
      toast.error("Logo en fazla 5 MB olabilir");
      return;
    }
    if (!dosya.type.startsWith("image/")) {
      toast.error("Lütfen bir görsel dosyası seçin");
      return;
    }
    if (logoOnizleme && logoOnizleme.startsWith("blob:")) {
      URL.revokeObjectURL(logoOnizleme);
    }
    setLogoDosya(dosya);
    setLogoOnizleme(URL.createObjectURL(dosya));
  }

  function logoKaldir() {
    setLogoDosya(null);
    if (logoOnizleme && logoOnizleme.startsWith("blob:")) {
      URL.revokeObjectURL(logoOnizleme);
    }
    setLogoOnizleme(null);
    if (logoInputRef.current) logoInputRef.current.value = "";
  }

  const { mutate: guncelle, isPending } = useMutation({
    mutationFn: (data: ProfilForm) =>
      firmaProfilGuncelle(data.ad, logoDosya),
    onSuccess: (updated) => {
      queryClient.setQueryData(queryKeys.firmaProfil(), updated);
      setLogoDosya(null);
      setLogoOnizleme(updated.logoUrl ?? null);
      if (logoInputRef.current) logoInputRef.current.value = "";
      toast.success("Firma profili kaydedildi.");
    },
    onError: (err: Error) => {
      toast.error("Kaydedilemedi", { description: err.message });
    },
  });

  if (!isTenantAdmin) {
    return (
      <div className="rounded-md border border-core-border bg-core-surface p-6">
        <p className="text-sm text-core-muted">Bu sayfaya erişim yetkiniz yok.</p>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-48 rounded-md" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Firma Profili" />
        <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
          <p className="flex items-center gap-2 text-sm text-core-danger">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
            Firma profili yüklenemedi.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="Firma Profili"
        aciklama="Firma adı ve logosu. Slug değiştirilemez."
      />

      <Card className="max-w-lg">
        <CardHeader>
          <CardTitle className="text-base">Firma Bilgileri</CardTitle>
          <CardDescription className="text-sm">
            Logo ve ad güncellenebilir. Misafir menüsünde ve panel başlığında
            kullanılır.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form
              onSubmit={form.handleSubmit((data) => guncelle(data))}
              className="space-y-5"
            >
              {/* Firma adı */}
              <FormField
                control={form.control}
                name="ad"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Firma Adı <span className="text-core-danger">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input placeholder="Firma adını girin" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Logo — dosya seç + önizle + R2 upload (PATCH /firma/profil) */}
              <div className="space-y-2">
                <FormLabel>Logo</FormLabel>
                {logoOnizleme ? (
                  <div className="relative flex h-24 w-24 items-center justify-center overflow-hidden rounded-md border border-core-border bg-core-surface-2">
                    <img
                      src={logoOnizleme}
                      alt="Firma logosu önizleme"
                      className="h-full w-full object-contain"
                    />
                    <button
                      type="button"
                      onClick={logoKaldir}
                      className="absolute right-1 top-1 rounded-full bg-core-surface/80 p-1 backdrop-blur-sm transition-colors hover:bg-core-surface"
                      aria-label="Logoyu kaldır"
                    >
                      <X className="h-3.5 w-3.5 text-core-fg" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => logoInputRef.current?.click()}
                    className="flex w-full flex-col items-center gap-2 rounded-md border border-dashed border-core-border bg-core-surface-2/50 py-6 text-sm text-core-muted transition-colors hover:border-core-accent/50 hover:bg-core-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-core-accent/40"
                  >
                    <Upload className="h-6 w-6" />
                    <span>Logo seç — JPG, PNG, WebP · maks. 5 MB</span>
                  </button>
                )}
                {logoOnizleme && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => logoInputRef.current?.click()}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Değiştir
                  </Button>
                )}
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={logoSec}
                />
                <p className="text-xs text-core-muted">
                  Görsel R2&apos;ye yüklenir; misafir menüsünde ve panelde
                  gösterilir.
                </p>
              </div>

              <Separator />

              {/* Slug — salt-okunur */}
              <div className="flex flex-col gap-1.5">
                <Label className="flex items-center gap-1.5 text-core-muted">
                  <Lock className="h-3.5 w-3.5" aria-hidden />
                  Slug (değiştirilemez)
                </Label>
                <div className="flex items-center gap-2 rounded-sm border border-core-border bg-core-surface-2 px-3 py-2">
                  <Building2 className="h-4 w-4 shrink-0 text-core-muted" aria-hidden />
                  <span className="font-mono text-sm text-core-muted">
                    {profil?.slug}
                  </span>
                </div>
                <p className="text-xs text-core-muted">
                  Slug QR kodlarına ve subdomain&apos;e bağlı olduğundan
                  değiştirilemez.
                </p>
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
