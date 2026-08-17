/**
 * Express global augmentation — Request.user alanını ekler.
 * Gerçek @types/express doğrudan devDependency olarak kurulu olduğundan
 * Request/Response/NextFunction'ın tüm diğer üyeleri oradan gelir.
 */
import "express";

declare global {
  namespace Express {
    interface Request {
      user?: {
        userId: string;
        tenantId: string | null;
        role: "platform_admin" | "tenant_admin" | "tenant_user";
      };
      /** ApiKeyGuard tarafından set edilir (public/randevu/*) — R4. */
      randevuPublic?: {
        tenantId: string;
        apiKeyId: string;
        izinliOriginler: string[];
      };
      /** N8nKeyGuard tarafından set edilir (n8n/randevu/*) — prd-randevu-n8n.md §2.1. */
      n8n?: {
        tenantId: string;
        keyId: string;
      };
    }
  }
}

export {};
