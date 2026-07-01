import { Injectable, Logger } from "@nestjs/common";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

/**
 * FilesService — Cloudflare R2 (S3 uyumlu) dosya servisi (prd.md Dosya Depolama).
 * Firma izolasyonu: key öneki daima `tenant/<tenantId>/...`.
 * public: misafire açık (örn. QR ürün görseli). private: imzalı/süreli URL.
 * R2 env yoksa graceful: WARN + deterministik stub URL (dev/test); hata fırlatmaz.
 */
@Injectable()
export class FilesService {
  private readonly logger = new Logger(FilesService.name);
  private readonly client: S3Client | null;
  private readonly bucket = process.env.R2_BUCKET ?? "kodbox-dev";
  private readonly publicBase = process.env.R2_PUBLIC_BASE ?? "";

  constructor() {
    const endpoint = process.env.R2_ENDPOINT;
    const accessKeyId = process.env.R2_ACCESS_KEY_ID;
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
    if (endpoint && accessKeyId && secretAccessKey) {
      this.client = new S3Client({
        region: "auto",
        endpoint,
        credentials: { accessKeyId, secretAccessKey },
      });
    } else {
      this.client = null;
      this.logger.warn("R2 env yok — dosya servisi stub modunda (yalnız dev/test).");
    }
  }

  private key(tenantId: string, name: string): string {
    return `tenant/${tenantId}/${name.replace(/^\/+/, "")}`;
  }

  async uploadPublic(tenantId: string, name: string, body: Buffer, contentType: string): Promise<string> {
    const key = this.key(tenantId, name);
    if (!this.client) return `${this.publicBase}/${key}`;
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }),
    );
    return `${this.publicBase}/${key}`;
  }

  async uploadPrivate(tenantId: string, name: string, body: Buffer, contentType: string): Promise<string> {
    const key = this.key(tenantId, name);
    if (!this.client) return key;
    await this.client.send(
      new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }),
    );
    return key;
  }

  async signedUrl(key: string, ttlSec = 900): Promise<string> {
    if (!this.client) return `${this.publicBase}/${key}?stub=1`;
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
      expiresIn: ttlSec,
    });
  }
}
