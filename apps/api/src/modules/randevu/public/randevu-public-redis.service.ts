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
