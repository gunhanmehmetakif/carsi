/**
 * RandevuPublicRedisService — public API guard/idempotency katmanının paylaştığı
 * tek Redis bağlantısı (IORedis — qr-menu.service.ts / push-queue.service.ts ile
 * aynı bağlantı deseni, MODULE-STANDARD'da başka bir Redis client seçimi yok).
 *
 * IpRateLimitGuard (sliding-window sayaç) + Idempotency-Key eşlemesi burada yaşar.
 */
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import IORedis, { Redis } from "ioredis";

@Injectable()
export class RandevuPublicRedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RandevuPublicRedisService.name);
  private client!: Redis;

  onModuleInit(): void {
    const url = process.env.REDIS_URL ?? "redis://localhost:6399";
    this.client = new IORedis(url, { maxRetriesPerRequest: null });
  }

  async onModuleDestroy(): Promise<void> {
    await this.client?.quit();
  }

  /**
   * Sabit pencereli sayaç (basit ve öngörülebilir; PRD "Redis sliding-window"
   * niyetini INCR+EXPIRE ile karşılar — ayrı bir sliding-window kütüphanesi
   * seçilmedi, mevcut ioredis yeterli).
   * @returns pencere içindeki güncel istek sayısı (limit ile guard karşılaştırır).
   */
  async sayacArttir(anahtar: string, pencereSn: number): Promise<number> {
    const sonuc = await this.client
      .multi()
      .incr(anahtar)
      .expire(anahtar, pencereSn, "NX")
      .exec();
    const sayim = sonuc?.[0]?.[1];
    return typeof sayim === "number" ? sayim : Number(sayim ?? 0);
  }

  // ---------------------------------------------------------------------------
  // API key çözümleme önbelleği (`prd-kvkk.md` K11, denetim bulgusu B7)
  //
  // Sorun: her public istek (GET dahil) bir RLS-bypass DB sorgusu ve buna bağlı bir
  // `audit_log` satırı üretiyordu → denetim kaydı ziyaretçi IP'leriyle sınırsız büyüyordu.
  // Çözüm: key→tenant çözümlemesi kısa TTL ile önbelleklenir; bypass audit'i YALNIZ
  // gerçek DB sorgusunda yazılır. Böylece PRD Mimari #9 ("bypass sorgusu audit'e yazılır")
  // birebir korunur — sadece bypass'ın kendisi seyrekleşir.
  //
  // Entitlement kontrolü ÖNBELLEKLENMEZ (RLS'li ucuz sorgu, bypass değil): "modül firmada
  // kapatılınca public uçlar anında durur" kabul kriteri (KK#8) aynen korunsun diye.
  // ---------------------------------------------------------------------------

  private apiKeyAnahtari(apiKeyHash: string): string {
    return `randevu:apikey:${apiKeyHash}`;
  }

  async apiKeyCozumGetir(apiKeyHash: string): Promise<string | null> {
    return this.client.get(this.apiKeyAnahtari(apiKeyHash));
  }

  async apiKeyCozumKaydet(apiKeyHash: string, deger: string, ttlSn: number): Promise<void> {
    await this.client.set(this.apiKeyAnahtari(apiKeyHash), deger, "EX", ttlSn);
  }

  /**
   * Önbelleği anında düşürür — anahtar iptal/yenileme yaşam döngüsünde ZORUNLU çağrılır.
   * "API key iptal edildiğinde anında geçersiz olur" (prd-randevu.md KK#6) garantisi
   * bu çağrıya bağlıdır; önbellek TTL'inin dolmasını beklemek o kriteri ihlal ederdi.
   */
  async apiKeyCozumSil(apiKeyHash: string): Promise<void> {
    await this.client.del(this.apiKeyAnahtari(apiKeyHash));
  }

  // ---------------------------------------------------------------------------
  // n8n key çözümleme önbelleği (prd-randevu-n8n.md §2.1) — api key deseninin ikizi.
  // Ayrı namespace (`n8nkey:`) → public API key'le karışmaz. İptal/yenileme anında
  // düşer ("iptal edilen key sonraki istekte 401" garantisi, K1 auth zinciriyle aynı).
  // ---------------------------------------------------------------------------

  private n8nKeyAnahtari(apiKeyHash: string): string {
    return `randevu:n8nkey:${apiKeyHash}`;
  }

  async n8nKeyCozumGetir(apiKeyHash: string): Promise<string | null> {
    return this.client.get(this.n8nKeyAnahtari(apiKeyHash));
  }

  async n8nKeyCozumKaydet(apiKeyHash: string, deger: string, ttlSn: number): Promise<void> {
    await this.client.set(this.n8nKeyAnahtari(apiKeyHash), deger, "EX", ttlSn);
  }

  async n8nKeyCozumSil(apiKeyHash: string): Promise<void> {
    await this.client.del(this.n8nKeyAnahtari(apiKeyHash));
  }

  /** Idempotency-Key → randevu sonucu (kısa TTL, yalnız ilk başarılı sonuç saklanır). */
  async idempotencySonucGetir(anahtar: string): Promise<string | null> {
    return this.client.get(`randevu:idem:${anahtar}`);
  }

  async idempotencySonucKaydet(anahtar: string, deger: string, ttlSn: number): Promise<void> {
    await this.client.set(`randevu:idem:${anahtar}`, deger, "EX", ttlSn, "NX");
  }

  get raw(): Redis {
    return this.client;
  }
}
