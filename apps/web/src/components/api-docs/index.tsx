'use client';

/**
 * API Dokümanları — paylaşılan sunum bileşenleri. Süper admin ana sayfası
 * (modül seçici) ve modül döküman sayfası bunları kullanır.
 *
 * Not: Sayfa jeneriktir — manifestlerde `firmaModulApiler` ilan eden modülleri
 * (§1.19) listeler ve backend'in PUBLIC-scoped OpenAPI spec'ini render eder.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BookText, Globe, KeyRound, AlertCircle, ChevronRight, Copy, Check, ShieldCheck } from 'lucide-react';

import { Skeleton } from '@/components/ui/skeleton';
import type { ModuleManifest } from '@kodbox/module-contract';
import {
  API_BASE,
  SPEC_URL,
  TURNSTILE_SITE_KEY,
  METOT_RENK,
  ornekCikar,
  govdeSemasi,
  jsonYaz,
  curlUret,
  type OpenApiSpec,
  type OpenApiSema,
  type UcSatiri,
} from './helpers';

export type SpecDurum = 'yukleniyor' | 'hazir' | 'hata';

/** Public OpenAPI spec'ini çeker (iptal-güvenli). */
export function useApiSpec(): { spec: OpenApiSpec | null; durum: SpecDurum } {
  const [spec, setSpec] = useState<OpenApiSpec | null>(null);
  const [durum, setDurum] = useState<SpecDurum>('yukleniyor');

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

  return { spec, durum };
}

// ── Küçük parçalar ──────────────────────────────────────────────────────────────

export function AltBaslik({ children }: { children: React.ReactNode }) {
  return <p className="text-xs font-semibold uppercase tracking-[0.08em] text-core-muted">{children}</p>;
}

export function KodBloku({ icerik }: { icerik: string }) {
  const [kopyalandi, setKopyalandi] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(icerik).then(() => {
            setKopyalandi(true);
            setTimeout(() => setKopyalandi(false), 1500);
          });
        }}
        className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-sm border border-core-border bg-core-surface px-2 py-1 text-xs text-core-muted hover:text-core-fg"
      >
        {kopyalandi ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
        {kopyalandi ? 'Kopyalandı' : 'Kopyala'}
      </button>
      <pre className="overflow-x-auto rounded-md border border-core-border bg-core-surface-2 p-3 pr-20 font-mono text-xs leading-relaxed text-core-fg">
        <code>{icerik}</code>
      </pre>
    </div>
  );
}

/** İstek gövdesi şemasını okunur bir alan tablosuna indirger. */
function GovdeAlanlari({ sema }: { sema: OpenApiSema }) {
  const props = sema.properties ?? {};
  const zorunlular = new Set(sema.required ?? []);
  const satirlar = Object.entries(props);
  if (!satirlar.length) return null;
  return (
    <div className="overflow-x-auto rounded-md border border-core-border">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-core-border bg-core-surface-2 text-xs uppercase tracking-wide text-core-muted">
          <tr>
            <th className="px-3 py-2 font-medium">Alan</th>
            <th className="px-3 py-2 font-medium">Tip</th>
            <th className="px-3 py-2 font-medium">Zorunlu</th>
            <th className="px-3 py-2 font-medium">Açıklama</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-core-border">
          {satirlar.map(([ad, alan]) => {
            const tip =
              alan.type === 'array'
                ? `${alan.items?.type ?? 'any'}[]`
                : alan.enum
                  ? alan.enum.join(' | ')
                  : alan.type ?? 'any';
            return (
              <tr key={ad} className="align-top">
                <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-core-fg">{ad}</td>
                <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-core-muted">
                  {tip}
                  {alan.nullable ? ' | null' : ''}
                </td>
                <td className="px-3 py-2">
                  {zorunlular.has(ad) ? (
                    <span className="rounded-sm bg-core-danger-soft px-1.5 py-0.5 text-xs text-core-danger">zorunlu</span>
                  ) : (
                    <span className="text-xs text-core-muted">opsiyonel</span>
                  )}
                </td>
                <td className="px-3 py-2 text-xs text-core-muted">{alan.description ?? ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ── Uç kartı (genişleyebilir tam sözleşme) ───────────────────────────────────────

function UcKarti({ uc }: { uc: UcSatiri }) {
  const [acik, setAcik] = useState(false);
  const queryler = (uc.op.parameters ?? []).filter((p) => p.in === 'query');
  const govdeSema = govdeSemasi(uc.op);
  const govdeOrnek = ornekCikar(uc.op.requestBody?.content);
  const basari = uc.op.responses?.['200'] ?? uc.op.responses?.['201'];
  const basariKod = uc.op.responses?.['200'] ? '200' : uc.op.responses?.['201'] ? '201' : null;
  const basariOrnek = ornekCikar(basari?.content);
  const hatalar = Object.entries(uc.op.responses ?? {}).filter(([k]) => Number(k) >= 400);

  return (
    <li className="overflow-hidden">
      <button
        type="button"
        onClick={() => setAcik((v) => !v)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-core-surface-2"
      >
        <ChevronRight className={`h-4 w-4 shrink-0 text-core-muted transition-transform ${acik ? 'rotate-90' : ''}`} />
        <span className={`inline-flex w-fit flex-none items-center rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold uppercase ${METOT_RENK[uc.method]}`}>
          {uc.method}
        </span>
        <code className="break-all font-mono text-sm text-core-fg">{uc.yol}</code>
        <span className="ml-auto hidden text-sm text-core-muted sm:block sm:text-right">{uc.op.summary ?? ''}</span>
      </button>

      {acik && (
        <div className="space-y-5 border-t border-core-border bg-core-surface-2/40 px-4 py-4 sm:px-6">
          {uc.op.description && <p className="text-sm leading-relaxed text-core-fg">{uc.op.description}</p>}

          <div className="space-y-1.5">
            <AltBaslik>İstek</AltBaslik>
            <code className="block break-all rounded-md border border-core-border bg-core-surface px-3 py-2 font-mono text-xs text-core-fg">
              {uc.method.toUpperCase()} {API_BASE}{uc.yol}
            </code>
          </div>

          {queryler.length > 0 && (
            <div className="space-y-1.5">
              <AltBaslik>Query parametreleri</AltBaslik>
              <div className="overflow-x-auto rounded-md border border-core-border">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-core-border bg-core-surface-2 text-xs uppercase tracking-wide text-core-muted">
                    <tr>
                      <th className="px-3 py-2 font-medium">Ad</th>
                      <th className="px-3 py-2 font-medium">Zorunlu</th>
                      <th className="px-3 py-2 font-medium">Örnek</th>
                      <th className="px-3 py-2 font-medium">Açıklama</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-core-border">
                    {queryler.map((p) => (
                      <tr key={p.name} className="align-top">
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-core-fg">{p.name}</td>
                        <td className="px-3 py-2">
                          {p.required ? (
                            <span className="rounded-sm bg-core-danger-soft px-1.5 py-0.5 text-xs text-core-danger">zorunlu</span>
                          ) : (
                            <span className="text-xs text-core-muted">opsiyonel</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-core-muted">{String(p.example ?? '—')}</td>
                        <td className="px-3 py-2 text-xs text-core-muted">{p.description ?? ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {govdeSema && (
            <div className="space-y-1.5">
              <AltBaslik>İstek gövdesi</AltBaslik>
              <GovdeAlanlari sema={govdeSema} />
            </div>
          )}
          {govdeOrnek !== undefined && (
            <div className="space-y-1.5">
              <AltBaslik>İstek gövdesi — örnek</AltBaslik>
              <KodBloku icerik={jsonYaz(govdeOrnek)} />
            </div>
          )}

          {basariOrnek !== undefined && (
            <div className="space-y-1.5">
              <AltBaslik>Yanıt — {basariKod} (örnek)</AltBaslik>
              {basari?.description && <p className="text-xs text-core-muted">{basari.description}</p>}
              <KodBloku icerik={jsonYaz(basariOrnek)} />
            </div>
          )}

          {hatalar.length > 0 && (
            <div className="space-y-1.5">
              <AltBaslik>Hata yanıtları</AltBaslik>
              <div className="overflow-x-auto rounded-md border border-core-border">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-core-border bg-core-surface-2 text-xs uppercase tracking-wide text-core-muted">
                    <tr>
                      <th className="px-3 py-2 font-medium">Durum</th>
                      <th className="px-3 py-2 font-medium">Açıklama</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-core-border">
                    {hatalar.map(([kod, y]) => (
                      <tr key={kod} className="align-top">
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-core-fg">{kod}</td>
                        <td className="px-3 py-2 text-xs text-core-muted">{y.description ?? ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <AltBaslik>cURL</AltBaslik>
            <KodBloku icerik={curlUret(uc)} />
          </div>
        </div>
      )}
    </li>
  );
}

// ── Genel bilgiler (statik, jenerik public-API sözleşmesi) ───────────────────────

export function GenelBilgiler() {
  return (
    <section className="space-y-4 rounded-md border border-core-border bg-core-surface p-5">
      <div className="flex items-center gap-2">
        <Globe className="h-5 w-5 text-core-accent-bright" />
        <h2 className="font-display text-lg font-semibold text-core-fg">Genel Bilgiler</h2>
      </div>

      <div className="space-y-1.5">
        <AltBaslik>Base URL</AltBaslik>
        <code className="block break-all rounded-md border border-core-border bg-core-surface-2 px-3 py-2 font-mono text-xs text-core-fg">
          {API_BASE}
        </code>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <AltBaslik>Kimlik doğrulama</AltBaslik>
          <ul className="list-disc space-y-1 pl-4 text-sm text-core-muted">
            <li>
              Her isteğe <code className="font-mono text-xs text-core-fg">X-Api-Key: &lt;firma-anahtarı&gt;</code> başlığı eklenir
              (<code className="font-mono text-xs text-core-fg">Authorization: Bearer &lt;key&gt;</code> de kabul edilir).
            </li>
            <li>İstek firmanın izinli <strong className="text-core-fg">origin</strong> listesinden gelmelidir.</li>
            <li>IP başına dakikalık istek limiti uygulanır.</li>
            <li>POST için Cloudflare <strong className="text-core-fg">Turnstile</strong> token&apos;ı zorunludur.</li>
          </ul>
        </div>
        <div className="space-y-1.5">
          <AltBaslik>Yanıt zarfları</AltBaslik>
          <p className="text-sm text-core-muted">Başarı — tüm yanıtlar <code className="font-mono text-xs text-core-fg">data</code> zarfındadır:</p>
          <KodBloku icerik={'{\n  "data": { /* sonuç */ }\n}'} />
          <p className="text-sm text-core-muted">Hata:</p>
          <KodBloku icerik={'{\n  "error": {\n    "code": "SLOT_DOLU",\n    "message": "Bu saat aralığında zaten aktif/beklemede bir randevu var",\n    "details": {}\n  }\n}'} />
        </div>
      </div>

      {/* Cloudflare Turnstile site key — public, firma sitesine gömülür (env'den) */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-core-accent-bright" />
          <AltBaslik>Cloudflare Turnstile — site key</AltBaslik>
        </div>
        {TURNSTILE_SITE_KEY ? (
          <>
            <KodBloku icerik={TURNSTILE_SITE_KEY} />
            <p className="text-sm text-core-muted">
              Firma web sitenizdeki Turnstile widget&apos;ında{' '}
              <code className="font-mono text-xs text-core-fg">data-sitekey</code> olarak kullanın. Widget&apos;ın ürettiği
              token, <code className="font-mono text-xs text-core-fg">POST /public/randevu</code> gövdesinde{' '}
              <code className="font-mono text-xs text-core-fg">turnstileToken</code> alanına gönderilir.
            </p>
          </>
        ) : (
          <div className="flex items-start gap-2 rounded-md border border-core-warn/30 bg-core-warn-soft p-3 text-sm text-core-warn">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Turnstile site key henüz yapılandırılmadı. Sunucuya{' '}
              <code className="font-mono text-xs">NEXT_PUBLIC_TURNSTILE_SITE_KEY</code> ortam değişkeni girildiğinde burada görünür.
            </span>
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <AltBaslik>Transport / kimlik hataları</AltBaslik>
        <div className="overflow-x-auto rounded-md border border-core-border">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-core-border bg-core-surface-2 text-xs uppercase tracking-wide text-core-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Durum</th>
                <th className="px-3 py-2 font-medium">Kod</th>
                <th className="px-3 py-2 font-medium">Anlamı</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-core-border">
              {[
                ['401', 'API_KEY_GECERSIZ', 'API anahtarı yok / geçersiz / iptal edilmiş.'],
                ['403', 'ORIGIN_IZINSIZ', 'İstek origin’i firmanın izinli listesinde değil.'],
                ['403', 'TURNSTILE_BASARISIZ', 'Turnstile doğrulaması geçmedi (yalnız POST).'],
                ['429', 'RATE_LIMIT', 'IP başına dakikalık istek limiti aşıldı.'],
              ].map(([d, k, a]) => (
                <tr key={k} className="align-top">
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-core-fg">{d}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-xs text-core-accent">{k}</td>
                  <td className="px-3 py-2 text-xs text-core-muted">{a}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="space-y-1.5">
        <AltBaslik>Idempotency (POST)</AltBaslik>
        <p className="text-sm text-core-muted">
          <code className="font-mono text-xs text-core-fg">Idempotency-Key</code> başlığı ile aynı anahtar 10 dakika içinde tekrar
          gönderilirse ilk yanıt döner — çift gönderim (double-submit) böylece önlenir.
        </p>
      </div>
    </section>
  );
}

// ── Modül döküman gövdesi (kartlar + uç listesi) ─────────────────────────────────

export function ModulDokuman({
  modul,
  ucler,
  durum,
}: {
  modul: ModuleManifest;
  ucler: UcSatiri[];
  durum: SpecDurum;
}) {
  return (
    <section className="space-y-4">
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

      {/* Uç listesi (OpenAPI) — her uç genişletilebilir tam sözleşme */}
      <div className="rounded-md border border-core-border bg-core-surface">
        <div className="border-b border-core-border px-4 py-2.5">
          <AltBaslik>Uçlar — tıklayarak tam sözleşmeyi aç</AltBaslik>
        </div>

        {durum === 'yukleniyor' ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-10 w-full" />)}
          </div>
        ) : durum === 'hata' ? (
          <div className="flex items-center gap-2 p-4 text-sm text-core-danger">
            <AlertCircle className="h-4 w-4 shrink-0" /> API dokümanı yüklenemedi.
          </div>
        ) : ucler.length === 0 ? (
          <p className="p-4 text-sm text-core-muted">Belgelenmiş uç bulunamadı.</p>
        ) : (
          <ul className="divide-y divide-core-border">
            {ucler.map((u) => (
              <UcKarti key={`${u.method}-${u.yol}`} uc={u} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

// ── Modül seçici (ana sayfa) ────────────────────────────────────────────────────

export function ModulKartListesi({ moduller }: { moduller: ModuleManifest[] }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {moduller.map((modul) => {
        const apiSayisi = modul.firmaModulApiler?.length ?? 0;
        return (
          <Link
            key={modul.id}
            href={`/admin/api-dokumanlari/${modul.id}`}
            className="group flex items-start gap-3 rounded-md border border-core-border bg-core-surface p-4 transition-colors hover:border-core-accent/40 hover:bg-core-surface-2"
          >
            <BookText className="mt-0.5 h-5 w-5 shrink-0 text-core-accent-bright" />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-core-fg">{modul.ad}</p>
              <p className="mt-0.5 text-sm text-core-muted">
                {apiSayisi} dış API · {(modul.firmaModulApiler ?? []).map((a) => a.ad).join(', ')}
              </p>
            </div>
            <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-core-muted transition-transform group-hover:translate-x-0.5" />
          </Link>
        );
      })}
    </div>
  );
}
