import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from "@nestjs/common";
import { Observable } from "rxjs";
import { map } from "rxjs/operators";

/** Standart başarı yanıtı zarfı (BACKEND.md §5.2). */
export interface SuccessResponse<T> {
  data: T;
  meta?: Record<string, unknown>;
}

/**
 * ResponseInterceptor — handler dönüşünü `{ data, meta? }` zarfına sarar.
 *
 * Zaten `data` anahtar içeren nesnelere dokunulmaz (meta korunur).
 * `null` ve `undefined` → `{ data: null/undefined }`.
 *
 * Global olarak main.ts'te `app.useGlobalInterceptors(new ResponseInterceptor())` ile bağlanır.
 */
@Injectable()
export class ResponseInterceptor<T>
  implements NestInterceptor<T, SuccessResponse<T>>
{
  intercept(
    _context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<SuccessResponse<T>> {
    return next.handle().pipe(
      map((value): SuccessResponse<T> => {
        // Zaten sarılmışsa (data anahtarı var) olduğu gibi döndür
        if (
          value !== null &&
          value !== undefined &&
          typeof value === "object" &&
          "data" in (value as object)
        ) {
          return value as unknown as SuccessResponse<T>;
        }

        return { data: value };
      }),
    );
  }
}
