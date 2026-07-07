import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from "@nestjs/common";
import type { Server } from "socket.io";
import IORedis, { Redis } from "ioredis";

const REVOKE_CHANNEL = "session.revoked";

/**
 * RealtimeService — modüllerin realtime kapısı (BUILD CONTRACT §2, prd.md Realtime).
 * emitToTenant: yalnız ilgili firma odasına yayınlar (tenant izolasyonu realtime'da da).
 * emitToUser: yalnız ilgili kullanıcının odasına yayınlar (Bildirim Çekirdek Servisi, BACKEND.md §5.6).
 * revokeSession: Redis pub-sub ile ilgili canlı soket(ler)i zorla düşürür (Socket revocation).
 */
@Injectable()
export class RealtimeService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RealtimeService.name);
  private server: Server | null = null;
  private pub!: Redis;
  private sub!: Redis;

  onModuleInit(): void {
    const url = process.env.REDIS_URL ?? "redis://localhost:6399";
    this.pub = new IORedis(url, { maxRetriesPerRequest: null });
    this.sub = new IORedis(url, { maxRetriesPerRequest: null });
    void this.sub.subscribe(REVOKE_CHANNEL);
    this.sub.on("message", (channel, message) => {
      if (channel !== REVOKE_CHANNEL || !this.server) return;
      try {
        const { userId, sessionId } = JSON.parse(message) as { userId: string; sessionId?: string };
        this.disconnectUser(userId, sessionId);
      } catch {
        /* yut */
      }
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pub?.quit();
    await this.sub?.quit();
  }

  /** Gateway afterInit'te server referansını verir. */
  setServer(server: Server): void {
    this.server = server;
  }

  /** Bir firmanın odasına olay yayınla (yalnız o firma alır). */
  emitToTenant(tenantId: string, event: string, payload: unknown): void {
    this.server?.to(`tenant:${tenantId}`).emit(event, payload);
  }

  /**
   * Bir kullanıcının odasına olay yayınla (Bildirim Çekirdek Servisi, BACKEND.md §5.6).
   * Kullanıcının açık tüm sekme/cihazlarına ulaşır (`user:{userId}` odası).
   */
  emitToUser(userId: string, event: string, payload: unknown): void {
    this.server?.to(`user:${userId}`).emit(event, payload);
  }

  /**
   * Tüm bağlı platform_admin oturumlarına olay yayınla ('platform' odası).
   * Sistem Uyarıları için kullanılır (AlertsService.raise → /admin panosu).
   */
  emitToPlatform(event: string, payload: unknown): void {
    this.server?.to("platform").emit(event, payload);
  }

  /** Oturum/cihaz iptal edildi → soketleri düşür (çok-instance için pub-sub). */
  revokeSession(userId: string, sessionId?: string): void {
    void this.pub.publish(REVOKE_CHANNEL, JSON.stringify({ userId, sessionId }));
  }

  private disconnectUser(userId: string, sessionId?: string): void {
    if (!this.server) return;
    for (const [, socket] of this.server.sockets.sockets) {
      const data = socket.data as { userId?: string; sessionId?: string };
      if (data.userId === userId && (!sessionId || data.sessionId === sessionId)) {
        socket.emit("session.revoked", { reason: "oturum-kapatildi" });
        socket.disconnect(true);
      }
    }
  }
}
