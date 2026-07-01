"use client";

/**
 * /kullanicilar — Çalışan listesi (FRONTEND.md §6.C.2).
 * Yalnız tenant_admin. Limit dahilinde çalışan oluştur + grant yönetimi.
 * Yeni çalışan: form → davet linki üretilir + ekranda gösterilir (elle iletilir).
 * Sil: soft delete (limitten düşer).
 */

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  Plus,
  MoreHorizontal,
  Users,
  Copy,
  Check,
  AlertCircle,
  AlertTriangle,
  ChevronRight,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";
import { tr } from "date-fns/locale";

import { kullanicilarApi, firmaApi } from "@/lib/api/endpoints";
import { queryKeys } from "@/lib/query/keys";
import { useAuthStore } from "@/lib/store";
import { useRealtime } from "@/lib/realtime";
import { PageHeader } from "@/components/core/PageHeader";
import { DataTable, type ColumnDef } from "@/components/core/DataTable";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { ConfirmDialog } from "@/components/core/ConfirmDialog";
import type { UserOzetDto } from "@kodbox/shared-types";

// ── Şema ─────────────────────────────────────────────────────────────────────

const calısanSchema = z.object({
  ad: z.string().min(2, "Ad en az 2 karakter olmalıdır"),
  eposta: z.string().email("Geçerli bir e-posta adresi girin"),
});

type CalisanForm = z.infer<typeof calısanSchema>;

// ── Yardımcılar ────────────────────────────────────────────────────────────────

function formatTarih(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return format(new Date(iso), "d MMM yyyy, HH:mm", { locale: tr });
  } catch {
    return "—";
  }
}

// ── Bileşen ──────────────────────────────────────────────────────────────────

export default function KullanicilarPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.currentUser);
  const isTenantAdmin = currentUser?.role === "tenant_admin";

  // Dialogs
  const [yeniDialogAcik, setYeniDialogAcik] = useState(false);
  const [davetLinki, setDavetLinki] = useState<string | null>(null);
  const [silinecekId, setSilinecekId] = useState<string | null>(null);
  const [kopyalandi, setKopyalandi] = useState(false);

  // Firma profili (kullanıcı limiti)
  const { data: profil } = useQuery({
    queryKey: queryKeys.firmaProfil(),
    queryFn: firmaApi.getProfil,
    enabled: isTenantAdmin,
  });

  // Kullanıcı listesi
  const {
    data: kullanicilar = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: queryKeys.kullanicilar(),
    queryFn: kullanicilarApi.liste,
    enabled: isTenantAdmin,
  });

  // Realtime: yeni kullanıcı oluşturulunca liste güncelle
  useRealtime("kullanici.guncellendi", () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.kullanicilar() });
  });

  // Form
  const form = useForm<CalisanForm>({
    resolver: zodResolver(calısanSchema),
    defaultValues: { ad: "", eposta: "" },
  });

  // Yeni çalışan oluştur
  const { mutate: olustur, isPending: olusturuluyor } = useMutation({
    mutationFn: kullanicilarApi.olustur,
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.kullanicilar() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.firmaProfil() });
      form.reset();
      setDavetLinki(data.kurulumLinki);
      toast.success("Çalışan oluşturuldu", {
        description: "Davet linki aşağıda gösterilmektedir.",
      });
    },
    onError: (err: Error) => {
      const msg = err.message ?? "Çalışan oluşturulamadı.";
      if (msg.includes("eposta")) {
        form.setError("eposta", { message: "Bu e-posta zaten kullanımda." });
      } else {
        toast.error("Hata", { description: msg });
      }
    },
  });

  // Sil (soft delete)
  const { mutate: sil } = useMutation({
    mutationFn: (id: string) => kullanicilarApi.sil(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.kullanicilar() });
      void queryClient.invalidateQueries({ queryKey: queryKeys.firmaProfil() });
      setSilinecekId(null);
      toast.success("Çalışan silindi.");
    },
    onError: (err: Error) => {
      toast.error("Silinemedi", { description: err.message });
    },
  });

  // Limit kontrolü
  const limitDoldu =
    profil != null &&
    profil.aktifKullaniciSayisi >= profil.kullaniciLimiti;

  // Kopyala
  async function kopyalaLink() {
    if (!davetLinki) return;
    await navigator.clipboard.writeText(davetLinki);
    setKopyalandi(true);
    setTimeout(() => setKopyalandi(false), 2000);
    toast.success("Link kopyalandı.");
  }

  function handleYeniDialogAc() {
    setDavetLinki(null);
    form.reset();
    setYeniDialogAcik(true);
  }

  function handleDialogKapat() {
    setYeniDialogAcik(false);
    setDavetLinki(null);
    form.reset();
  }

  // Tablo kolonları
  const kolonlar: ColumnDef<UserOzetDto>[] = [
    {
      key: "ad",
      header: "Ad",
      cell: (row) => (
        <span className="font-medium text-core-fg">{row.ad}</span>
      ),
    },
    { key: "eposta", header: "E-posta" },
    {
      key: "deletedAt",
      header: "Durum",
      cell: (row) =>
        row.deletedAt ? (
          <Badge variant="pasif" dot>
            Pasif
          </Badge>
        ) : (
          <Badge variant="aktif" dot>
            Aktif
          </Badge>
        ),
    },
    {
      key: "sonGirisAt",
      header: "Son Giriş",
      cell: (row) => (
        <span className="font-mono text-xs tabular-nums text-core-muted">
          {formatTarih(row.sonGirisAt)}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      cell: (row) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              aria-label="İşlemler"
              className="h-8 w-8 p-0"
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onClick={() => router.push(`/kullanicilar/${row.id}`)}
            >
              <ChevronRight className="h-4 w-4" />
              Yetkileri Düzenle
            </DropdownMenuItem>
            {!row.deletedAt && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  destructive
                  onClick={() => setSilinecekId(row.id)}
                >
                  <Trash2 className="h-4 w-4" />
                  Sil
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  if (!isTenantAdmin) {
    return (
      <div className="rounded-md border border-core-border bg-core-surface p-6">
        <p className="text-sm text-core-muted">
          Bu sayfaya erişim yetkiniz yok.
        </p>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader baslik="Kullanıcılar" />
        <div className="rounded-md border border-core-danger-soft bg-core-danger-soft p-4">
          <p className="flex items-center gap-2 text-sm text-core-danger">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
            Kullanıcılar yüklenemedi. Lütfen sayfayı yenileyin.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        baslik={
          profil
            ? `Kullanıcılar (${profil.aktifKullaniciSayisi}/${profil.kullaniciLimiti})`
            : "Kullanıcılar"
        }
        aksiyon={
          <Button
            onClick={handleYeniDialogAc}
            disabled={limitDoldu}
            size="md"
            title={limitDoldu ? "Kullanıcı limiti doldu" : undefined}
          >
            <Plus className="h-4 w-4" />
            Çalışan Ekle
          </Button>
        }
      />

      {/* Overflow wrapper for mobile horizontal scroll */}
      <div className="overflow-x-auto">
        <DataTable
          columns={kolonlar}
          data={kullanicilar as UserOzetDto[]}
          loading={isLoading}
          emptyTitle="Henüz çalışan yok"
          emptyDescription="İlk çalışanı eklemek için + Çalışan Ekle butonunu kullanın."
          emptyAksiyon={
            !limitDoldu && (
              <Button onClick={handleYeniDialogAc} size="md">
                <Plus className="h-4 w-4" />
                Çalışan Ekle
              </Button>
            )
          }
          getRowKey={(row) => row.id}
        />
      </div>

      {/* Yeni Çalışan Dialog */}
      <Dialog open={yeniDialogAcik} onOpenChange={(o) => !o && handleDialogKapat()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Yeni Çalışan</DialogTitle>
            <DialogDescription>
              Çalışan oluşturulduktan sonra davet linki görüntülenecek. Linki
              çalışana siz iletmelisiniz.
            </DialogDescription>
          </DialogHeader>

          {davetLinki ? (
            /* Davet linki göster */
            <div className="space-y-4 py-2">
              <div className="rounded-md border border-core-warn bg-core-warn-soft p-3">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-core-warn">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  Bu linki çalışana siz iletmelisiniz (72 saat geçerli)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Input
                  value={davetLinki}
                  readOnly
                  className="flex-1 font-mono text-xs"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={kopyalaLink}
                  aria-label="Linki kopyala"
                >
                  {kopyalandi ? (
                    <Check className="h-4 w-4 text-core-success" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </Button>
              </div>
              <DialogFooter>
                <Button onClick={handleDialogKapat} size="md">
                  Tamam
                </Button>
              </DialogFooter>
            </div>
          ) : (
            /* Çalışan formu */
            <Form {...form}>
              <form
                onSubmit={form.handleSubmit((data) => olustur(data))}
                className="space-y-4"
              >
                <FormField
                  control={form.control}
                  name="ad"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Ad Soyad <span className="text-core-danger">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input placeholder="Ahmet Yılmaz" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="eposta"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        E-posta <span className="text-core-danger">*</span>
                      </FormLabel>
                      <FormControl>
                        <Input
                          type="email"
                          placeholder="ahmet@firma.com"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <DialogFooter>
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={handleDialogKapat}
                    disabled={olusturuluyor}
                  >
                    Vazgeç
                  </Button>
                  <Button type="submit" size="md" disabled={olusturuluyor}>
                    {olusturuluyor ? (
                      <>
                        <Spinner className="h-4 w-4" />
                        Oluşturuluyor…
                      </>
                    ) : (
                      "Oluştur"
                    )}
                  </Button>
                </DialogFooter>
              </form>
            </Form>
          )}
        </DialogContent>
      </Dialog>

      {/* Silme onay dialog */}
      <ConfirmDialog
        open={silinecekId !== null}
        onOpenChange={(o) => !o && setSilinecekId(null)}
        baslik="Çalışanı sil"
        aciklama="Bu çalışan pasif hale getirilecek. Geçmiş işlem kayıtları korunur."
        onayButonu="Sil"
        yikici
        onConfirm={() => {
          if (silinecekId) sil(silinecekId);
        }}
      />
    </div>
  );
}
