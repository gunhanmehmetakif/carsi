import { PrismaClient, Prisma } from "@prisma/client";

/**
 * Tenant Prisma Client Extension (BACKEND.md §3, prd.md Rev 1.4).
 *
 * Her tenant işlemini, ilk komutu `SET LOCAL app.tenant_id` olan TEK bir
 * interactive transaction'a sarar. `set_config(..., true)` = transaction-scoped
 * (`SET LOCAL`) → bağlantı havuzundan (pool) gelen bir sonraki istek "kirli"
 * tenant_id görmez.
 *
 * Neden `$transaction([rawSetConfig, query(args)])` (array biçimi)?
 *   Prisma extension'ın `query()` çağrısı, set_config'i çalıştırdığımız tx'e
 *   otomatik bağlanmaz. Array-biçimli sıralı transaction İKİ ifadeyi de AYNI
 *   bağlantıda/transaction'da çalıştırır → `SET LOCAL` asıl sorguya uygulanır.
 *   Bu, Prisma+Postgres RLS için kullanılan standart desendir.
 */
export function createTenantClient(base: PrismaClient, tenantId: string) {
  return base.$extends({
    name: "tenant-rls",
    query: {
      $allModels: {
        async $allOperations({ args, query }) {
          const [, result] = await base.$transaction([
            base.$executeRaw`SELECT set_config('app.tenant_id', ${tenantId}, true)`,
            query(args) as Prisma.PrismaPromise<unknown>,
          ]);
          return result;
        },
      },
    },
  });
}

export type TenantClient = ReturnType<typeof createTenantClient>;
