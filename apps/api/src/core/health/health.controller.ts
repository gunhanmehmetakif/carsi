import { Controller, Get } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";

/**
 * /health — Coolify sağlık kontrolü (DEPLOY.md §5). Global prefix'ten muaf
 * (main.ts `exclude`). DB erişilebilirliğini de kontrol eder.
 */
@Controller("health")
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async health() {
    let db = "down";
    try {
      await this.prisma.base.$queryRaw`SELECT 1`;
      db = "up";
    } catch {
      db = "down";
    }
    return {
      data: {
        status: db === "up" ? "ok" : "degraded",
        db,
        ts: new Date().toISOString(),
      },
    };
  }
}
