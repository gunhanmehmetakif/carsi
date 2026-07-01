import { Global, Module } from "@nestjs/common";
import { PrismaService } from "./prisma.service";

/**
 * Global PrismaModule — base (app/RLS) + admin (bypass) istemcileri ve
 * tenant-scoped istemci fabrikası tüm çekirdek modüllere açılır.
 */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
