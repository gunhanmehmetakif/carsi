import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import type { Response } from "express";
import { AppError } from "../errors";

/** Standart hata yanıtı zarfı (BACKEND.md §5.2). */
interface ErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

/**
 * AllExceptionsFilter — global hata yakalayıcı (main.ts'te useGlobalFilters ile bağlanır).
 *
 * Dönüştürdüğü tipler:
 *   - AppError      → hata koduna göre HTTP status + `{ error: { code, message, details } }`
 *   - HttpException → NestJS yerleşik → koda çevrilir
 *   - Diğer         → 500 INTERNAL
 *
 * HTTP kod eşlemesi (BACKEND.md §5.2):
 *   UNAUTHENTICATED → 401
 *   FORBIDDEN / TWO_FA_REQUIRED → 403
 *   NOT_FOUND → 404
 *   CONFLICT → 409
 *   VALIDATION → 422 (+ details alan bazlı)
 *   RATE_LIMITED → 429
 *   INTERNAL → 500
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let status: number;
    let code: string;
    let message: string;
    let details: unknown;

    if (exception instanceof AppError) {
      status = this.statusFromCode(exception.code, exception.httpStatus);
      code = exception.code;
      message = exception.message;
      details = exception.details;
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = this.codeFromStatus(status);
      const resp = exception.getResponse();
      if (typeof resp === "string") {
        message = resp;
      } else if (typeof resp === "object" && resp !== null) {
        const r = resp as Record<string, unknown>;
        const msg = r["message"];
        message =
          Array.isArray(msg)
            ? (msg as string[]).join("; ")
            : typeof msg === "string"
              ? msg
              : exception.message;
      } else {
        message = exception.message;
      }
    } else {
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      code = "INTERNAL";
      message = "Sunucu hatası";
      if (exception instanceof Error) {
        this.logger.error(
          `Beklenmeyen hata: ${exception.message}`,
          exception.stack,
        );
      } else {
        this.logger.error("Beklenmeyen hata", String(exception));
      }
    }

    const body: ErrorBody = {
      error: {
        code,
        message,
        ...(details !== undefined && { details }),
      },
    };

    response.status(status).json(body);
  }

  private statusFromCode(code: string, httpStatus?: number): number {
    if (httpStatus) return httpStatus;
    const map: Record<string, number> = {
      UNAUTHENTICATED: 401,
      FORBIDDEN: 403,
      TWO_FA_REQUIRED: 403,
      NOT_FOUND: 404,
      CONFLICT: 409,
      VALIDATION: 422,
      RATE_LIMITED: 429,
      INTERNAL: 500,
    };
    return map[code] ?? 500;
  }

  private codeFromStatus(status: number): string {
    const map: Record<number, string> = {
      400: "VALIDATION",
      401: "UNAUTHENTICATED",
      403: "FORBIDDEN",
      404: "NOT_FOUND",
      409: "CONFLICT",
      422: "VALIDATION",
      429: "RATE_LIMITED",
      500: "INTERNAL",
    };
    return map[status] ?? "INTERNAL";
  }
}
