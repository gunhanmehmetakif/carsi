import { Global, Module } from "@nestjs/common";
import { TrashService } from "./trash.service";
import { TrashProcessor } from "./trash.processor";

/**
 * TrashModule — 30 gün çöp kutusu + BullMQ purge job (BUILD CONTRACT §2).
 *
 * @Global: TrashService projenin her yerinde import gerektirmeden inject edilebilir.
 * Yıkıcı silmelerde (firma / modül tam silme) çağıran servis moveToTrash() kullanır.
 *
 * TrashProcessor: BullMQ Worker olarak OnModuleInit'te başlar;
 *   tekrarlı job (her 1 saat) ekler ve purge_at geçmiş öğeleri hard-siler.
 *
 * Class adı ve dosya yolu BUILD CONTRACT §3 app.module import'uyla BİREBİR:
 *   TrashModule → core/trash/trash.module
 *
 * Bağımlılıklar: PrismaModule (@Global), CommonModule (@Global) → AuditService,
 *   AlertsModule (@Global) → AlertsService. Modül bazlı import gerektirmez.
 */
@Global()
@Module({
  providers: [TrashService, TrashProcessor],
  exports: [TrashService],
})
export class TrashModule {}
