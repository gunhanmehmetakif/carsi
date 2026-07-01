import { SetMetadata } from "@nestjs/common";
import type { CurrentUser } from "./current-user.decorator";

/** Metadata anahtarı — RolesGuard bu anahtarla okur. */
export const ROLES_KEY = "roles";

/**
 * @Roles(...roles) — bir endpoint için zorunlu rolleri belirler.
 * RolesGuard tarafından işlenir.
 *
 * @param roles İzin verilen roller (UserRol enum değerleri)
 *
 * @example
 * \@Get('firmalar')
 * \@UseGuards(JwtAuthGuard, RolesGuard)
 * \@Roles('platform_admin')
 * listFirmalar() { ... }
 */
export const Roles = (...roles: CurrentUser["role"][]) =>
  SetMetadata(ROLES_KEY, roles);
