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
import { Globe, KeyRound, AlertCircle, ChevronRight, Copy, Check, ShieldCheck, Server, Download } from 'lucide-react';

import { Skeleton } from '@/components/ui/skeleton';
import type { ModulApiTanimi } from '@kodbox/module-contract';
import { apiRouteId } from './helpers';
import {
  N8N_API_BASE,
  apiBase,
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
  const sunucu = uc.yol.includes('/n8n/'); // n8n = iç-ağ base (DEPLOY.md §5.1)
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
              {uc.method.toUpperCase()} {apiBase(sunucu)}{uc.yol}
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

// ── Genel bilgiler (her iki yüzey için ORTAK: base URL + yanıt zarfları) ─────────

export function GenelBilgiler({ sunucu = false }: { sunucu?: boolean }) {
  const n8nAdresYok = sunucu && !N8N_API_BASE;
  return (
    <section className="space-y-4 rounded-md border border-core-border bg-core-surface p-5">
      <div className="flex items-center gap-2">
        <Globe className="h-5 w-5 text-core-accent-bright" />
        <h2 className="font-display text-lg font-semibold text-core-fg">Genel Bilgiler</h2>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <AltBaslik>Base URL{sunucu ? ' (iç ağ — n8n)' : ''}</AltBaslik>
          <code className="block break-all rounded-md border border-core-border bg-core-surface-2 px-3 py-2 font-mono text-xs text-core-fg">
            {apiBase(sunucu)}
          </code>
          {sunucu ? (
            n8nAdresYok ? (
              <div className="flex items-start gap-2 rounded-md border border-core-warn/30 bg-core-warn-soft p-3 text-sm text-core-warn">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  n8n iç-ağ adresi henüz yapılandırılmadı (<code className="font-mono text-xs">NEXT_PUBLIC_N8N_API_BASE</code>).
                  Yukarıdaki değer yalnız biçim örneğidir — Coolify api servis adıyla değiştirilir (DEPLOY.md §5.1).
                </span>
              </div>
            ) : (
              <p className="text-sm text-core-muted">
                <strong className="text-core-fg">Bu yüzey halka açık değildir.</strong> n8n, API&apos;ye yalnız
                sunucunun iç ağından ulaşır; public <code className="font-mono text-xs text-core-fg">api.kodbox.com.tr</code>{' '}
                üzerinden <code className="font-mono text-xs text-core-fg">/n8n/*</code> bloklanır (DEPLOY.md §5.1).
              </p>
            )
          ) : (
            <p className="text-sm text-core-muted">
              Kimlik doğrulama her yüzey için aşağıda ayrı ayrı açıklanır (web-formu ve n8n farklı korunur).
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <AltBaslik>Yanıt zarfları</AltBaslik>
          <p className="text-sm text-core-muted">Başarı — tüm yanıtlar <code className="font-mono text-xs text-core-fg">data</code> zarfındadır:</p>
          <KodBloku icerik={'{\n  "data": { /* sonuç */ }\n}'} />
          <p className="text-sm text-core-muted">Hata:</p>
          <KodBloku icerik={'{\n  "error": {\n    "code": "SLOT_DOLU",\n    "message": "...",\n    "details": {}\n  }\n}'} />
        </div>
      </div>
    </section>
  );
}

// ── API-bazlı kimlik doğrulama özeti (public vs n8n ayrı) ───────────────────────

function ApiAuthOzeti({ api }: { api: ModulApiTanimi }) {
  const sunucu = !api.originDestekli; // n8n = sunucu-sunucu (Turnstile/Origin yok)
  const hatalar: [string, string, string][] = sunucu
    ? [
        ['401', 'N8N_KEY_GECERSIZ', 'n8n anahtarı yok / geçersiz / iptal ya da n8n API kapalı.'],
        ['403', 'IP_IZINSIZ', 'İstemci IP’si firmanın izinli IP listesinde değil.'],
        ['403', 'YETKISIZ_TELEFON', 'talepEdenTelefon yetkili personel listesinde değil (K1).'],
        ['429', 'RATE_LIMIT', 'Anahtar başına dakikalık istek limiti aşıldı.'],
      ]
    : [
        ['401', 'API_KEY_GECERSIZ', 'API anahtarı yok / geçersiz / iptal edilmiş.'],
        ['403', 'ORIGIN_IZINSIZ', 'İstek origin’i firmanın izinli listesinde değil.'],
        ['403', 'TURNSTILE_BASARISIZ', 'Turnstile doğrulaması geçmedi (yalnız POST).'],
        ['429', 'RATE_LIMIT', 'IP başına dakikalık istek limiti aşıldı.'],
      ];

  return (
    <div className="space-y-3 rounded-md border border-core-border bg-core-surface-2/40 p-4">
      <div className="flex items-center gap-1.5">
        <KeyRound className="h-4 w-4 text-core-accent-bright" />
        <AltBaslik>Kimlik doğrulama</AltBaslik>
      </div>
      <ul className="list-disc space-y-1 pl-4 text-sm text-core-muted">
        <li>
          Her isteğe{' '}
          <code className="font-mono text-xs text-core-fg">X-Api-Key: {sunucu ? 'nk_<n8n-anahtarı>' : '<firma-anahtarı>'}</code>{' '}
          başlığı eklenir (<code className="font-mono text-xs text-core-fg">Authorization: Bearer</code> de kabul).
        </li>
        {sunucu ? (
          <>
            <li><strong className="text-core-fg">Turnstile ve Origin YOK</strong> — güvenilir sunucu-sunucu yüzeyi (n8n tarayıcı değildir).</li>
            <li><strong className="text-core-fg">Birincil koruma ağ izolasyonudur:</strong> bu yüzey halka açık değildir; yalnız sunucunun iç ağından erişilir (üstte Base URL).</li>
            <li>(İkincil, opsiyonel) firma bir <strong className="text-core-fg">IP allowlist</strong> tanımlayabilir; liste dışı IP → <code className="font-mono text-xs">403 IP_IZINSIZ</code>.</li>
            <li>
              Hassas uçlarda (oluştur / iptal / ara / gün-blokla / <strong className="text-core-fg">rapor</strong>) istekte{' '}
              <code className="font-mono text-xs text-core-fg">talepEdenTelefon</code> zorunludur ve firmanın{' '}
              <strong className="text-core-fg">yetkili telefon</strong> listesinde bulunmalıdır; değilse{' '}
              <code className="font-mono text-xs">403 YETKISIZ_TELEFON</code>. Bu erişimler KVKK için detaylı loglanır.
            </li>
            <li>
              Katalog okumalarında (müsait gün/saat, sebep, çalışan, dil, kvkk-metin) da{' '}
              <code className="font-mono text-xs text-core-fg">talepEdenTelefon</code> zorunludur ve{' '}
              <strong className="text-core-fg">her çağrı loglanır</strong>; ancak PII dönmediğinden yetkisiz numara{' '}
              <strong className="text-core-fg">reddedilmez</strong> (müşteri akışı da kullanır).
            </li>
            <li>Anahtar başına dakikalık istek limiti uygulanır.</li>
          </>
        ) : (
          <>
            <li>İstek firmanın izinli <strong className="text-core-fg">origin</strong> listesinden gelmelidir.</li>
            <li>POST için Cloudflare <strong className="text-core-fg">Turnstile</strong> token’ı zorunludur.</li>
            <li>IP başına dakikalık istek limiti uygulanır.</li>
            <li>
              <code className="font-mono text-xs text-core-fg">Idempotency-Key</code> ile aynı anahtar 10 dk içinde tekrar
              gönderilirse ilk yanıt döner (double-submit önlemi).
            </li>
          </>
        )}
      </ul>

      {!sunucu && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-core-accent-bright" />
            <AltBaslik>Cloudflare Turnstile — site key</AltBaslik>
          </div>
          {TURNSTILE_SITE_KEY ? (
            <KodBloku icerik={TURNSTILE_SITE_KEY} />
          ) : (
            <div className="flex items-start gap-2 rounded-md border border-core-warn/30 bg-core-warn-soft p-3 text-sm text-core-warn">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Turnstile site key henüz yapılandırılmadı (<code className="font-mono text-xs">NEXT_PUBLIC_TURNSTILE_SITE_KEY</code>).
              </span>
            </div>
          )}
        </div>
      )}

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
              {hatalar.map(([d, k, a]) => (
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
    </div>
  );
}

// ── Tek dış API bölümü (public / n8n AYRI render edilir) ─────────────────────────

export function ApiBolumu({
  api,
  ucler,
  durum,
  onIndir,
}: {
  api: ModulApiTanimi;
  ucler: UcSatiri[];
  durum: SpecDurum;
  onIndir: () => void;
}) {
  const sunucu = !api.originDestekli;
  return (
    <section className="space-y-4 rounded-md border border-core-border bg-core-surface p-5">
      {/* Başlık: API adı + rozet + kendi Markdown indirmesi */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {sunucu ? <Server className="h-5 w-5 text-core-accent-bright" /> : <Globe className="h-5 w-5 text-core-accent-bright" />}
            <h2 className="font-display text-lg font-semibold text-core-fg">{api.ad}</h2>
          </div>
          {api.aciklama && <p className="mt-1 text-sm text-core-muted">{api.aciklama}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            {api.capability && (
              <span className="inline-flex items-center gap-1 rounded-sm bg-core-surface-2 px-2 py-0.5 text-xs text-core-muted">
                <KeyRound className="h-3 w-3" /> {api.capability}
              </span>
            )}
            <span className="inline-flex items-center gap-1 rounded-sm bg-core-surface-2 px-2 py-0.5 text-xs text-core-muted">
              {sunucu ? <><Server className="h-3 w-3" /> Sunucu-sunucu (n8n)</> : <><Globe className="h-3 w-3" /> Origin allowlist</>}
            </span>
          </div>
        </div>
        <button
          type="button"
          disabled={durum !== 'hazir' || ucler.length === 0}
          onClick={onIndir}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-core-border bg-core-surface px-3 py-2 text-sm font-medium text-core-fg hover:bg-core-surface-2 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Download className="h-4 w-4" /> Markdown indir
        </button>
      </div>

      <ApiAuthOzeti api={api} />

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

// ── API seçici (ana sayfa) — her dış API AYRI kart/AYRI sayfa ────────────────────

interface KartModul {
  id: string;
  ad: string;
  firmaModulApiler?: ModulApiTanimi[];
}

/**
 * Her modülün HER dış API'sini ayrı kart olarak listeler — örn. randevu → iki kart:
 * "Public Randevu API" (`/admin/api-dokumanlari/randevu`) ve "n8n Otomasyon API"
 * (`/admin/api-dokumanlari/randevu-n8n`). Yüzeyler ayrı sayfalarda yaşar.
 */
export function ApiKartListesi({ moduller }: { moduller: KartModul[] }) {
  const girdiler = moduller.flatMap((m) =>
    (m.firmaModulApiler ?? []).map((api) => ({ routeId: apiRouteId(m.id, api.id), modulAd: m.ad, api })),
  );
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {girdiler.map((g) => {
        const sunucu = !g.api.originDestekli;
        return (
          <Link
            key={g.routeId}
            href={`/admin/api-dokumanlari/${g.routeId}`}
            className="group flex items-start gap-3 rounded-md border border-core-border bg-core-surface p-4 transition-colors hover:border-core-accent/40 hover:bg-core-surface-2"
          >
            {sunucu ? (
              <Server className="mt-0.5 h-5 w-5 shrink-0 text-core-accent-bright" />
            ) : (
              <Globe className="mt-0.5 h-5 w-5 shrink-0 text-core-accent-bright" />
            )}
            <div className="min-w-0 flex-1">
              <p className="font-medium text-core-fg">{g.api.ad}</p>
              <p className="mt-0.5 text-sm text-core-muted">
                {g.modulAd}
                {g.api.aciklama ? ` · ${g.api.aciklama}` : ''}
              </p>
            </div>
            <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-core-muted transition-transform group-hover:translate-x-0.5" />
          </Link>
        );
      })}
    </div>
  );
}
