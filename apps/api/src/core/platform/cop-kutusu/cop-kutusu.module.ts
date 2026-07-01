/**
 * CopKutusuModule — Platform çöp kutusu modülü (BACKEND.md §5.5).
 * GET /cop-kutusu, POST /cop-kutusu/:id/geri-yukle.
 * Yalnız platform_admin.
 * TrashModule global olduğundan import gerekmez.
 */
import { Module } from "@nestjs/common";
import { CopKutusuController } from "./cop-kutusu.controller";
import { CopKutusuService } from "./cop-kutusu.service";

@Module({
  controllers: [CopKutusuController],
  providers: [CopKutusuService],
})
export class CopKutusuModule {}
