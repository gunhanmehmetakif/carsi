import { Logger } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import {
  OnGatewayInit,
  OnGatewayConnection,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import type { Server, Socket } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import IORedis from "ioredis";
import { RealtimeService } from "./realtime.service";

interface HandshakePayload {
  sub: string;
  tenantId: string | null;
  role: string;
  sessionId?: string;
}

/**
 * RealtimeGateway — Socket.io (BACKEND.md §5.6, prd.md Realtime).
 * Handshake JWT ile doğrulanır; oda = token'daki tenant_id ('tenant:<id>').
 * İstemcinin bildirdiği firma kimliğine ASLA güvenilmez. Doğrulanmamış soket düşürülür.
 * Oda genişlemesi (Bildirim Çekirdek Servisi, BACKEND.md §5.6): doğrulanan her soket
 * `tenant:{tenantId}` odasına ek olarak `user:{userId}` odasına da katılır — userId
 * token'dan (`payload.sub`), istemciye ASLA güvenilmez.
 * Çok-instance için @socket.io/redis-adapter (pub-sub).
 */
@WebSocketGateway({ cors: { origin: true, credentials: true } })
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwt: JwtService,
    private readonly realtime: RealtimeService,
  ) {}

  afterInit(server: Server): void {
    const url = process.env.REDIS_URL ?? "redis://localhost:6399";
    const pub = new IORedis(url, { maxRetriesPerRequest: null });
    const sub = pub.duplicate();
    server.adapter(createAdapter(pub, sub));
    this.realtime.setServer(server);
    this.logger.log("Socket.io gateway hazır (redis adapter).");
  }

  handleConnection(client: Socket): void {
    const token = (client.handshake.auth?.token as string | undefined) ?? undefined;
    if (!token) {
      client.disconnect(true);
      return;
    }
    try {
      const payload = this.jwt.verify<HandshakePayload>(token);
      if (!payload.tenantId) {
        // platform_admin firma odasına katılmaz; bunun yerine tüm platform_admin
        // oturumlarının ortak dinlediği 'platform' odasına katılır (Sistem Uyarıları
        // yayını — AlertsService.raise → RealtimeService.emitToPlatform).
        client.data = { userId: payload.sub, role: payload.role };
        void client.join(`user:${payload.sub}`);
        void client.join("platform");
        return;
      }
      client.data = { userId: payload.sub, tenantId: payload.tenantId, sessionId: payload.sessionId };
      void client.join(`tenant:${payload.tenantId}`);
      void client.join(`user:${payload.sub}`);
    } catch {
      client.disconnect(true);
    }
  }
}
