import { PipeTransform, Injectable, ArgumentMetadata } from "@nestjs/common";
import { validation } from "../errors";

/**
 * Zod şemasının `safeParse` arayüzü (v3 + v4 uyumlu duck-type).
 * Spesifik Zod tipine bağımlı olmadan çalışır.
 */
interface ZodLike {
  safeParse(input: unknown):
    | { success: true; data: unknown }
    | {
        success: false;
        error: { issues: Array<{ path: PropertyKey[]; message: string }> };
      };
}

/**
 * ZodValidationPipe — Zod şemasıyla istek body/param/query doğrulaması.
 *
 * Parse hatası → 422 VALIDATION + alan bazlı `details: { alan: "mesaj" }`.
 * Frontend react-hook-form `setError` ile eşleyebilir (BACKEND.md §5.4).
 *
 * @example
 * \@Post()
 * create(
 *   \@Body(new ZodValidationPipe(CreateUrunSchema)) dto: CreateUrunDto
 * ) { ... }
 */
@Injectable()
export class ZodValidationPipe implements PipeTransform {
  constructor(private readonly schema: ZodLike) {}

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  transform(value: unknown, _metadata: ArgumentMetadata): unknown {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const details = this.formatErrors(result.error);
      throw validation(details);
    }
    return result.data;
  }

  private formatErrors(error: {
    issues: Array<{ path: PropertyKey[]; message: string }>;
  }): Record<string, string> {
    const details: Record<string, string> = {};
    for (const issue of error.issues) {
      const key =
        issue.path.length > 0
          ? issue.path
              .filter((p) => typeof p !== "symbol")
              .join(".")
          : "genel";
      // İlk hata mesajı yeterli; üstüne yazılmasın
      if (!(key in details)) {
        details[key] = issue.message;
      }
    }
    return details;
  }
}
