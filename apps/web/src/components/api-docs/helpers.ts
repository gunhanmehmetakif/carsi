/**
 * API Dokümanları — saf yardımcılar (JSX yok). Süper admin API döküman sayfaları
 * (§1.19 "Modül Dış API'leri") bu katmanı paylaşır; drift olmaması için tek kaynak.
 *
 * Örnekler backend swagger anotasyonlarından (public.json) gelir — `randevu-public.controller.ts`
 * TEK doğruluk kaynağıdır. Burada yalnız spec → sunum/indirme dönüşümü yapılır.
 */

// ── OpenAPI (minimal) tipleri ──────────────────────────────────────────────────
export type HttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

export interface OpenApiParametre {
  name: string;
  in: 'query' | 'header' | 'path';
  required?: boolean;
  description?: string;
  example?: unknown;
  schema?: { type?: string; enum?: string[]; format?: string };
}
export interface OpenApiSema {
  type?: string;
  format?: string;
  nullable?: boolean;
  maxLength?: number;
  maxItems?: number;
  enum?: string[];
  example?: unknown;
  description?: string;
  required?: string[];
  items?: OpenApiSema;
  properties?: Record<string, OpenApiSema>;
}
export interface OpenApiMedya {
  example?: unknown;
  examples?: Record<string, { summary?: string; value?: unknown }>;
  schema?: OpenApiSema;
}
export interface OpenApiYanit {
  description?: string;
  content?: Record<string, OpenApiMedya>;
}
export interface OpenApiOperation {
  summary?: string;
  description?: string;
  tags?: string[];
  parameters?: OpenApiParametre[];
  requestBody?: { description?: string; required?: boolean; content?: Record<string, OpenApiMedya> };
  responses?: Record<string, OpenApiYanit>;
}
export interface OpenApiSpec {
  info?: { title?: string; description?: string; version?: string };
  paths?: Record<string, Partial<Record<HttpMethod, OpenApiOperation>>>;
}

export interface UcSatiri {
  method: HttpMethod;
  yol: string;
  op: OpenApiOperation;
}

/** Dış API ilan eden modül — `moduleManifests` üyesiyle uyumlu minimal şekil. */
export interface ApiliModul {
  id: string;
  ad: string;
}

// ── Sabitler ─────────────────────────────────────────────────────────────────
export const METOT_RENK: Record<HttpMethod, string> = {
  get: 'bg-core-accent-2/15 text-core-accent-2 border-core-accent-2/30',
  post: 'bg-core-accent-soft text-core-accent border-core-accent/30',
  put: 'bg-core-warn-soft text-core-warn border-core-warn/30',
  patch: 'bg-core-warn-soft text-core-warn border-core-warn/30',
  delete: 'bg-core-danger-soft text-core-danger border-core-danger/30',
};

export const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? 'http://localhost:3001/api/v1';
export const SPEC_URL = `${API_BASE}/api-docs/public.json`;

/**
 * n8n (sunucu-sunucu) yüzeyinin base URL'i. DEPLOY.md §5.1: bu yüzey HALKA AÇIK
 * DEĞİLDİR — n8n, API'ye yalnız Coolify iç Docker ağından ulaşır; public
 * `api.kodbox.com.tr` üzerinden `/n8n/*` bloklanır. Değer dağıtıma özgüdür
 * (Coolify api servis adı) → koda gömülmez, env'den gelir. BOŞSA public API_BASE'e
 * DÜŞMEZ (yanlış/bloklu adres vermemek için) — `apiBase()` placeholder döner ve UI
 * "yapılandırılmadı" uyarısı gösterir.
 */
export const N8N_API_BASE = process.env.NEXT_PUBLIC_N8N_API_BASE ?? '';

/** Env verilmediğinde dokümanda gösterilen iç-adres iskeleti (yalnız biçim örneği). */
export const N8N_API_BASE_PLACEHOLDER = 'http://<api-servis-adı>:3001/api/v1';

/** Bir yüzeyin base URL'i: sunucu(n8n) → iç base (yoksa placeholder); değilse public. */
export function apiBase(sunucu: boolean): string {
  if (!sunucu) return API_BASE;
  return N8N_API_BASE || N8N_API_BASE_PLACEHOLDER;
}

/**
 * Cloudflare Turnstile site key — platform geneli TEK site/secret çiftinin public
 * yarısı (DEPLOY.md §3; PRD-randevu Not #5). Public — sır değil; firma web sitesindeki
 * Turnstile widget'ına `data-sitekey` olarak gömülür. Boşsa henüz sağlanmamış demektir.
 */
export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '';

// ── Dönüşümler ─────────────────────────────────────────────────────────────────

/** Spec'i düz bir uç listesine indirger (path × method), metot sonra yol sıralı. */
export function uclariCikar(spec: OpenApiSpec | null): UcSatiri[] {
  if (!spec?.paths) return [];
  const satirlar: UcSatiri[] = [];
  for (const [yol, metotlar] of Object.entries(spec.paths)) {
    for (const [m, op] of Object.entries(metotlar) as [HttpMethod, OpenApiOperation][]) {
      satirlar.push({ method: m, yol, op });
    }
  }
  return satirlar.sort((a, b) => (a.method === b.method ? a.yol.localeCompare(b.yol) : a.method.localeCompare(b.method)));
}

/** Bir modülün uçları: `/public/<id>` yolunu taşıyanlar VEYA tag adında modül adı geçenler. */
export function modulUcleriFiltrele(ucler: UcSatiri[], modul: ApiliModul): UcSatiri[] {
  const modulAdi = modul.ad.toLocaleLowerCase('tr');
  return ucler.filter(
    (u) =>
      u.yol.includes(`/public/${modul.id}`) ||
      (u.op.tags ?? []).some((t) => t.toLocaleLowerCase('tr').includes(modulAdi)),
  );
}

/**
 * Tek bir dış API'nin (firmaModulApiler girdisi) uçları — yol öneki `/{apiId}/{modulId}`
 * (örn. `/public/randevu`, `/n8n/randevu`). Böylece aynı modülün public ve n8n
 * yüzeyleri AYRI bölümlerde render edilir (karışmaz).
 */
export function apiUcleriFiltrele(ucler: UcSatiri[], modulId: string, apiId: string): UcSatiri[] {
  return ucler.filter((u) => u.yol.includes(`/${apiId}/${modulId}`));
}

/**
 * Bir dış API'nin döküman sayfası route id'si. Her yüzey AYRI sayfada yaşar:
 *   - public → `<modulId>`            (örn. `/admin/api-dokumanlari/randevu`)
 *   - diğer  → `<modulId>-<apiId>`    (örn. `/admin/api-dokumanlari/randevu-n8n`)
 * `public` bilinçli olarak çıplak modül id'sini korur (geriye uyumlu link).
 */
export function apiRouteId(modulId: string, apiId: string): string {
  return apiId === 'public' ? modulId : `${modulId}-${apiId}`;
}

/** application/json medya nesnesinden örneği çıkarır (example | examples.*.value). */
export function ornekCikar(medya?: Record<string, OpenApiMedya>): unknown {
  const j = medya?.['application/json'];
  if (!j) return undefined;
  if (j.example !== undefined) return j.example;
  const ilk = j.examples ? Object.values(j.examples)[0] : undefined;
  return ilk?.value;
}

export function govdeSemasi(op: OpenApiOperation): OpenApiSema | undefined {
  return op.requestBody?.content?.['application/json']?.schema;
}

export function jsonYaz(v: unknown): string {
  return JSON.stringify(v, null, 2);
}

/** Bir uç için çalıştırılabilir cURL üretir. */
export function curlUret(uc: UcSatiri): string {
  const queryler = (uc.op.parameters ?? []).filter((p) => p.in === 'query');
  const qs = queryler.length
    ? '?' + queryler.map((p) => `${p.name}=${encodeURIComponent(String(p.example ?? `<${p.name}>`))}`).join('&')
    : '';
  const sunucu = uc.yol.includes('/n8n/');
  const url = `${apiBase(sunucu)}${uc.yol}${qs}`;
  const anahtarOrnek = sunucu ? 'nk_<FIRMA_N8N_ANAHTARI>' : '<FIRMA_API_ANAHTARI>';
  const satirlar = [`curl -X ${uc.method.toUpperCase()} "${url}" \\`, `  -H "X-Api-Key: ${anahtarOrnek}" \\`];
  if (uc.method !== 'get') {
    satirlar.push(`  -H "Content-Type: application/json" \\`);
    // Idempotency-Key yalnız public web-formu yüzeyinde geçerlidir (n8n kullanmaz).
    if (uc.yol.includes('/public/')) satirlar.push(`  -H "Idempotency-Key: <benzersiz-uuid>" \\`);
    const govde = ornekCikar(uc.op.requestBody?.content);
    if (govde !== undefined) {
      satirlar.push(`  -d '${JSON.stringify(govde)}'`);
    } else {
      satirlar[satirlar.length - 1] = satirlar[satirlar.length - 1].replace(/ \\$/, '');
    }
  } else {
    satirlar[satirlar.length - 1] = satirlar[satirlar.length - 1].replace(/ \\$/, '');
  }
  return satirlar.join('\n');
}

/**
 * Verilen uç listesini tek bir Markdown belgesine indirger (entegratöre teslim).
 * `apiId` verilirse kimlik-doğrulama bölümü o API yüzeyine göre yazılır:
 *   - `n8n`  → API-key (`nk_`) + yetkili-telefon (K1); Turnstile/Origin YOK.
 *   - diğer  → public web-formu: API-key + Origin + Turnstile.
 */
export function markdownUret(spec: OpenApiSpec, ucler: UcSatiri[], baslik?: string, apiId?: string): string {
  const n8nMi = apiId === 'n8n';
  const s: string[] = [];
  s.push(`# ${baslik ?? spec.info?.title ?? 'Entegrasyon API'}`);
  if (spec.info?.version) s.push(`\n**Sürüm:** ${spec.info.version}`);
  s.push(`\n**Base URL:** \`${apiBase(n8nMi)}\``);
  if (n8nMi) {
    s.push(
      '\n> **Erişim yalnız iç ağdan.** Bu yüzey halka açık değildir; n8n, Kodbox API\'sine ' +
        'sunucunun iç ağından (Coolify Docker) ulaşır. Public adres (`api.kodbox.com.tr`) ' +
        'üzerinden `/n8n/*` bloklanır (DEPLOY.md §5.1).',
    );
  }

  s.push('\n## Kimlik Doğrulama');
  if (n8nMi) {
    s.push('- `X-Api-Key: nk_<firma-n8n-anahtarı>` başlığı zorunludur (`Authorization: Bearer nk_<key>` de kabul edilir).');
    s.push('- **Turnstile ve Origin YOKTUR** — n8n güvenilir sunucu-sunucu yüzeyidir.');
    s.push('- **Birincil koruma ağ izolasyonudur:** yüzey yalnız iç ağdan erişilir (yukarı bkz.).');
    s.push('- (İkincil, opsiyonel) firma bir **IP allowlist** (`izinli_ipler`) tanımlayabilir; liste dışı IP → `403 IP_IZINSIZ`.');
    s.push('- **Hassas uçlarda (oluştur/iptal/ara/gün-blokla/rapor):** istekte `talepEdenTelefon` zorunludur ve firmanın **yetkili telefon** listesinde olmalıdır; değilse `403 YETKISIZ_TELEFON`. Bu erişimler KVKK için detaylı loglanır.');
    s.push('- **Katalog okumalarında (müsait gün/saat, sebep, çalışan, dil, kvkk-metin):** `talepEdenTelefon` yine zorunludur ve her çağrı loglanır; ancak PII dönmediğinden yetkisiz numara **reddedilmez** (müşteri akışı da bu uçları kullanır).');
    s.push('- Anahtar-başına dakikalık istek limiti uygulanır (aşımda `429 RATE_LIMIT`).');
  } else {
    s.push('- `X-Api-Key: <firma-anahtarı>` başlığı zorunludur (`Authorization: Bearer <key>` de kabul edilir).');
    s.push('- İstek, firmanın izinli origin listesinden gelmelidir (Origin allowlist).');
    s.push('- IP başına dakikalık istek limiti uygulanır (aşımda `429 RATE_LIMIT`).');

    s.push('\n## Cloudflare Turnstile');
    if (TURNSTILE_SITE_KEY) {
      s.push('POST isteğinde `turnstileToken` zorunludur. Web sitenizdeki Turnstile widget\'ında aşağıdaki site key\'i kullanın (`data-sitekey`):');
      s.push(`\n\`\`\`\n${TURNSTILE_SITE_KEY}\n\`\`\``);
    } else {
      s.push('POST isteğinde `turnstileToken` zorunludur. Turnstile site key henüz yapılandırılmadı.');
    }
  }

  s.push('\n## Yanıt Zarfları');
  s.push('Başarı: `{ "data": <sonuç> }` · Hata: `{ "error": { "code": "...", "message": "...", "details"?: ... } }`');

  s.push('\n## Uçlar\n');
  for (const uc of ucler) {
    s.push(`### ${uc.method.toUpperCase()} ${uc.yol}`);
    if (uc.op.summary) s.push(`\n**${uc.op.summary}**`);
    if (uc.op.description) s.push(`\n${uc.op.description}`);

    const params = uc.op.parameters ?? [];
    if (params.length) {
      s.push('\n**Parametreler**\n');
      s.push('| Ad | Yer | Zorunlu | Örnek | Açıklama |');
      s.push('| --- | --- | --- | --- | --- |');
      for (const p of params) {
        s.push(`| \`${p.name}\` | ${p.in} | ${p.required ? 'evet' : 'hayır'} | ${p.example ?? '—'} | ${p.description ?? ''} |`);
      }
    }

    const govde = ornekCikar(uc.op.requestBody?.content);
    if (govde !== undefined) {
      s.push('\n**İstek gövdesi (örnek)**\n');
      s.push('```json');
      s.push(jsonYaz(govde));
      s.push('```');
    }

    const basari = uc.op.responses?.['200'] ?? uc.op.responses?.['201'];
    const basariOrnek = ornekCikar(basari?.content);
    if (basariOrnek !== undefined) {
      s.push('\n**Başarı yanıtı (örnek)**\n');
      s.push('```json');
      s.push(jsonYaz(basariOrnek));
      s.push('```');
    }

    const hatalar = Object.entries(uc.op.responses ?? {}).filter(([k]) => Number(k) >= 400);
    if (hatalar.length) {
      s.push('\n**Hata yanıtları**\n');
      s.push('| Durum | Açıklama |');
      s.push('| --- | --- |');
      for (const [kod, y] of hatalar) s.push(`| ${kod} | ${y.description ?? ''} |`);
    }

    s.push('\n**cURL**\n');
    s.push('```bash');
    s.push(curlUret(uc));
    s.push('```\n');
  }
  return s.join('\n');
}

/** Bir metin içeriğini istemcide dosya olarak indirir. */
export function dosyaIndir(icerik: string, adi: string, tip: string): void {
  const blob = new Blob([icerik], { type: tip });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = adi;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
