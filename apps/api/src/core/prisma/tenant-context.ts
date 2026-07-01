import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Tenant bağlamı — request → service → prisma boyunca taşınır (BACKEND.md §3).
 * JWT'den okunan `tenant_id` burada tutulur; Prisma Client Extension bunu okuyup
 * her tenant işlemini `SET LOCAL app.tenant_id` ile sarar.
 */
export interface TenantStore {
  tenantId: string;
}

export const tenantStorage = new AsyncLocalStorage<TenantStore>();

/** Mevcut bağlamdaki tenant_id (yoksa undefined → fail-closed). */
export function getCurrentTenantId(): string | undefined {
  return tenantStorage.getStore()?.tenantId;
}

/** Verilen tenant bağlamında bir fonksiyon çalıştır. */
export function runWithTenant<T>(tenantId: string, fn: () => T): T {
  return tenantStorage.run({ tenantId }, fn);
}
