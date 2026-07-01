import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import type { Request } from "express";

/**
 * @ClientIp() — route handler parametresine istemci IP adresini enjekte eder.
 *
 * Öncelik sırası: X-Forwarded-For (proxy arkası) → req.ip → socket.remoteAddress.
 * Audit log ve rate-limit için kullanılır (SECURITY.md §4, BACKEND.md §5.2).
 *
 * @example
 * \@Post('login')
 * login(\@ClientIp() ip: string) { ... }
 */
export const ClientIp = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest<Request>();

    const forwarded = request.headers["x-forwarded-for"];
    if (forwarded) {
      const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
      return raw.split(",")[0].trim();
    }

    return request.ip ?? request.socket?.remoteAddress ?? "";
  },
);
