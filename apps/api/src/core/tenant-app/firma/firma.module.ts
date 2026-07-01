/**
 * FirmaModule — tenant_admin firma profil yönetimi (BUILD CONTRACT §1).
 * Path: core/tenant-app/firma/firma.module.ts
 *
 * Endpoint'ler: GET/PATCH /firma/profil
 *
 * FilesService doğrudan sağlanır (FilesModule stub; bağımsız örnek — stateless).
 * Bağımlılıklar:
 *   - CommonModule (@Global): AuditService, guard'lar inject edilir
 *   - PrismaModule (@Global): PrismaService inject edilir
 *   - FilesService: R2 logo yükleme (UploadPublic)
 */
import { Module } from "@nestjs/common";
import { FirmaService } from "./firma.service";
import { FirmaController } from "./firma.controller";
import { FilesService } from "../../files/files.service";

@Module({
  controllers: [FirmaController],
  providers: [FirmaService, FilesService],
})
export class FirmaModule {}
