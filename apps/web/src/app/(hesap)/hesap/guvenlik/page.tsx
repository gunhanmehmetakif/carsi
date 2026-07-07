"use client";

/**
 * /hesap/guvenlik — Şifre değiştir (FRONTEND.md §6.F.2).
 * meApi.changeSifre. (İleride 2FA enrollment da buraya eklenir.)
 */

import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation } from "@tanstack/react-query";
import { Eye, EyeOff, Bell, BellOff } from "lucide-react";
import { toast } from "sonner";

import { meApi, pushApi } from "@/lib/api/endpoints";
import {
  pushDesteginVar,
  mevcutPushAbonelik,
  pushAboneOl,
  pushAbonelikIptalEt,
  subscriptionToDto,
} from "@/lib/notifications/push-client";
import { PageHeader } from "@/components/core/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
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

function SifreInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [goster, setGoster] = useState(false);
  return (
    <div className="relative">
      <Input type={goster ? "text" : "password"} {...props} />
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

// ── Bildirimler (Web Push) ───────────────────────────────────────────────────
// FRONTEND.md §6.F.2 / §4.11 — per-cihaz abonelik aç/kapat.

type PushDurum = "yukleniyor" | "desteklenmiyor" | "abone" | "abone-degil";

function BildirimlerKarti() {
  const [durum, setDurum] = useState<PushDurum>("yukleniyor");
  const [subscription, setSubscription] = useState<PushSubscription | null>(null);
  const [isliyor, setIsliyor] = useState(false);

  useEffect(() => {
    let iptal = false;
    if (!pushDesteginVar()) {
      setDurum("desteklenmiyor");
      return;
    }
    mevcutPushAbonelik()
      .then((sub) => {
        if (iptal) return;
        setSubscription(sub);
        setDurum(sub ? "abone" : "abone-degil");
      })
      .catch(() => {
        if (!iptal) setDurum("abone-degil");
      });
    return () => {
      iptal = true;
    };
  }, []);

  const bildirimleriAc = async () => {
    setIsliyor(true);
    try {
      const sub = await pushAboneOl();
      if (!sub) {
        toast.error("Bildirimler açılamadı", {
          description: "Tarayıcı izni reddedildi veya bu cihazda desteklenmiyor.",
        });
        return;
      }
      await pushApi.abone(subscriptionToDto(sub));
      setSubscription(sub);
      setDurum("abone");
      toast.success("Bildirimler açıldı.");
    } catch (err) {
      toast.error("Bildirimler açılamadı", { description: (err as Error).message });
    } finally {
      setIsliyor(false);
    }
  };

  const bildirimleriKapat = async () => {
    if (!subscription) return;
    setIsliyor(true);
    try {
      const dto = subscriptionToDto(subscription);
      await pushAbonelikIptalEt(subscription);
      await pushApi.abonelikIptal({ endpoint: dto.endpoint });
      setSubscription(null);
      setDurum("abone-degil");
      toast.success("Bildirimler kapatıldı.");
    } catch (err) {
      toast.error("Bildirimler kapatılamadı", { description: (err as Error).message });
    } finally {
      setIsliyor(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {durum === "abone" ? (
              <Bell className="h-5 w-5 text-core-success" aria-hidden />
            ) : (
              <BellOff className="h-5 w-5 text-core-muted" aria-hidden />
            )}
            <CardTitle className="text-base">Bildirimler</CardTitle>
          </div>
          {durum === "abone" || durum === "abone-degil" ? (
            <Badge variant={durum === "abone" ? "aktif" : "pasif"} dot>
              {durum === "abone" ? "Aktif" : "Pasif"}
            </Badge>
          ) : null}
        </div>
        <CardDescription>
          Bu cihaz için tarayıcı bildirimlerini açın; garson çağrısı, duyuru gibi önemli
          olaylardan anında haberdar olun.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {durum === "yukleniyor" ? (
          <Spinner className="h-4 w-4" />
        ) : durum === "desteklenmiyor" ? (
          <p className="text-sm text-core-muted">
            Bu tarayıcı/cihaz Web Push bildirimlerini desteklemiyor.
          </p>
        ) : durum === "abone" ? (
          <div className="space-y-3">
            <p className="text-sm text-core-muted">
              Bu cihazda bildirimler açık. İstediğiniz zaman kapatabilirsiniz.
            </p>
            <Button
              variant="secondary"
              size="sm"
              onClick={bildirimleriKapat}
              disabled={isliyor}
            >
              {isliyor ? <Spinner className="h-4 w-4" /> : null}
              Bildirimleri Kapat
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-core-muted">
              Bu cihazda bildirimler kapalı. Açmak için tarayıcı izni gerekir.
            </p>
            <Button size="sm" onClick={bildirimleriAc} disabled={isliyor}>
              {isliyor ? <Spinner className="h-4 w-4" /> : null}
              Bildirimleri Aç
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ── Bileşen ──────────────────────────────────────────────────────────────────

export default function HesapGuvenlikPage() {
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
      if (
        msg.toLowerCase().includes("eski") ||
        msg.toLowerCase().includes("mevcut") ||
        msg.toLowerCase().includes("yanliş") ||
        msg.toLowerCase().includes("incorrect")
      ) {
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
        aciklama="Hesap güvenliği ve şifre ayarları."
      />

      <div className="max-w-lg">
        <BildirimlerKarti />
      </div>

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
