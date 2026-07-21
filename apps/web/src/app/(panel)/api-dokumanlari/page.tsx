'use client';

/**
 * API Dokümanları — jenerik, §1.19 "Modül Dış API'leri" üstüne.
 *
 * KAPSAM (kullanıcı kararı): şimdilik login sayfasında link YOK, nav/yönlendirme
 * YOK, herkese açık değil — route `(panel)` altında (auth'lu) ve **unlinked**;
 * link istenen yere sonra eklenir. Sayfa jenerik: manifestlerde `firmaModulApiler`
 * ilan eden modülleri (§1.19) listeler ve backend'in PUBLIC-scoped OpenAPI spec'ini
 * (`/api-docs/public.json` — yalnız `/public/*` uçları) modül-modül render eder.
 * Yeni dış-API'li modül eklendiğinde kendiliğinden burada görünür.
 */
import { useEffect, useState } from 'react';
import { BookText, KeyRound, Globe, AlertCircle } from 'lucide-react';

import { PageHeader } from '@/components/core/PageHeader';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { moduleManifests } from '@/lib/manifests';

// ── OpenAPI (minimal) tipleri ──────────────────────────────────────────────────
interface OpenApiOperation {
  summary?: string;
  description?: string;
  tags?: string[];
}
type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';
interface OpenApiSpec {
  info?: { title?: string; description?: string; version?: string };
  paths?: Record<string, Partial<Record<HttpMethod, OpenApiOperation>>>;
}

interface UcSatiri {
  method: HttpMethod;
  yol: string;
  op: OpenApiOperation;
}

const METOT_RENK: Record<HttpMethod, string> = {
  get: 'bg-core-accent-2/15 text-core-accent-2 border-core-accent-2/30',
  post: 'bg-core-accent-soft text-core-accent border-core-accent/30',
  put: 'bg-core-warn-soft text-core-warn border-core-warn/30',
  patch: 'bg-core-warn-soft text-core-warn border-core-warn/30',
  delete: 'bg-core-danger-soft text-core-danger border-core-danger/30',
};

const SPEC_URL = `${process.env.NEXT_PUBLIC_API_BASE ?? 'http://localhost:3001/api/v1'}/api-docs/public.json`;

/** Spec'i düz bir uç listesine indirger (path × method). */
function uclariCikar(spec: OpenApiSpec | null): UcSatiri[] {
  if (!spec?.paths) return [];
  const satirlar: UcSatiri[] = [];
  for (const [yol, metotlar] of Object.entries(spec.paths)) {
    for (const [m, op] of Object.entries(metotlar) as [HttpMethod, OpenApiOperation][]) {
      satirlar.push({ method: m, yol, op });
    }
  }
  return satirlar.sort((a, b) => a.yol.localeCompare(b.yol));
}

export default function ApiDokumanlariPage() {
  const [spec, setSpec] = useState<OpenApiSpec | null>(null);
  const [durum, setDurum] = useState<'yukleniyor' | 'hazir' | 'hata'>('yukleniyor');

  useEffect(() => {
    let iptal = false;
    (async () => {
      try {
        const res = await fetch(SPEC_URL, { headers: { Accept: 'application/json' } });
        if (!res.ok) throw new Error(String(res.status));
        const json = (await res.json()) as OpenApiSpec;
        if (!iptal) { setSpec(json); setDurum('hazir'); }
      } catch {
        if (!iptal) setDurum('hata');
      }
    })();
    return () => { iptal = true; };
  }, []);

  // §1.19 — dış API ilan eden modüller (jenerik; şu an: randevu).
  const apiliModuller = moduleManifests.filter((m) => (m.firmaModulApiler?.length ?? 0) > 0);
  const ucler = uclariCikar(spec);

  return (
    <div className="space-y-6">
      <PageHeader
        baslik="API Dokümanları"
        aciklama="Entegratöre (firma web sitesi) açık uçlar. Yalnız public API belgelenir; iç panel API'si burada yer almaz."
      />

      {apiliModuller.length === 0 ? (
        <EmptyState ikon={BookText} baslik="Dış API yok" aciklama="Henüz dış API ilan eden bir modül bulunmuyor." className="py-16" />
      ) : (
        apiliModuller.map((modul) => {
          // Bu modülün uçları: `/public/<modulId>` yolunu taşıyanlar VEYA tag adında
          // modül adı geçenler. (Başka modülün public uçları buraya sızmaz.)
          const modulAdi = modul.ad.toLocaleLowerCase('tr');
          const modulUcleri = ucler.filter(
            (u) =>
              u.yol.includes(`/public/${modul.id}`) ||
              (u.op.tags ?? []).some((t) => t.toLocaleLowerCase('tr').includes(modulAdi)),
          );

          return (
            <section key={modul.id} className="space-y-4">
              <div className="flex items-center gap-2">
                <BookText className="h-5 w-5 text-core-accent-bright" />
                <h2 className="font-display text-lg font-semibold text-core-fg">{modul.ad}</h2>
              </div>

              {/* Modülün ilan ettiği dış API'ler (§1.19 firmaModulApiler) */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(modul.firmaModulApiler ?? []).map((api) => (
                  <div key={api.id} className="rounded-md border border-core-border bg-core-surface p-4">
                    <p className="font-medium text-core-fg">{api.ad}</p>
                    {api.aciklama && <p className="mt-1 text-sm text-core-muted">{api.aciklama}</p>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {api.capability && (
                        <span className="inline-flex items-center gap-1 rounded-sm bg-core-surface-2 px-2 py-0.5 text-xs text-core-muted">
                          <KeyRound className="h-3 w-3" /> {api.capability}
                        </span>
                      )}
                      {api.originDestekli && (
                        <span className="inline-flex items-center gap-1 rounded-sm bg-core-surface-2 px-2 py-0.5 text-xs text-core-muted">
                          <Globe className="h-3 w-3" /> Origin allowlist
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Uç listesi (OpenAPI) */}
              <div className="rounded-md border border-core-border bg-core-surface">
                <div className="border-b border-core-border px-4 py-2.5">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">Uçlar</p>
                </div>

                {durum === 'yukleniyor' ? (
                  <div className="space-y-2 p-4">
                    {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-10 w-full" />)}
                  </div>
                ) : durum === 'hata' ? (
                  <div className="flex items-center gap-2 p-4 text-sm text-core-danger">
                    <AlertCircle className="h-4 w-4 shrink-0" /> API dokümanı yüklenemedi.
                  </div>
                ) : modulUcleri.length === 0 ? (
                  <p className="p-4 text-sm text-core-muted">Belgelenmiş uç bulunamadı.</p>
                ) : (
                  <ul className="divide-y divide-core-border">
                    {modulUcleri.map((u) => (
                      <li key={`${u.method}-${u.yol}`} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-3">
                        <span className={`inline-flex w-fit flex-none items-center rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold uppercase ${METOT_RENK[u.method]}`}>
                          {u.method}
                        </span>
                        <code className="break-all font-mono text-sm text-core-fg">{u.yol}</code>
                        <span className="text-sm text-core-muted sm:ml-auto sm:text-right">{u.op.summary ?? ''}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
