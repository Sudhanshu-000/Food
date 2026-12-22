import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { GATEWAY_HEADERS, type UserRole } from '@ghar-ka-khana/shared-types';
import { getEnv, requireEnv } from './config';
import { safeEqualString } from './crypto';
import type { GatewayRequest } from './user-context';

export const ROLES_METADATA_KEY = 'gkk:roles';

/** Restrict a controller/handler to specific roles (defense-in-depth behind gateway). */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_METADATA_KEY, roles);

function requestRole(req: GatewayRequest): UserRole | undefined {
  const value = req.headers[GATEWAY_HEADERS.USER_ROLE.toLowerCase()];
  const role = Array.isArray(value) ? value[0] : value;
  return role as UserRole | undefined;
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const required = this.reflector.getAllAndOverride<UserRole[]>(ROLES_METADATA_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const req = context.switchToHttp().getRequest<GatewayRequest>();
    const role = requestRole(req);
    if (!role) {
      throw new UnauthorizedException({ code: 'UNAUTHORIZED', message: 'Authentication required' });
    }
    if (!required.includes(role)) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'You do not have permission to perform this action',
      });
    }
    return true;
  }
}

/**
 * Guards service-to-service endpoints. Only callers presenting the shared
 * INTERNAL_SERVICE_TOKEN header can reach /internal/* routes (and gateway
 * refuses to proxy /internal/* from the public internet).
 */
@Injectable()
export class InternalGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest<GatewayRequest>();
    const provided = req.headers[GATEWAY_HEADERS.INTERNAL_TOKEN.toLowerCase()];
    const token = Array.isArray(provided) ? provided[0] : provided;
    const expected = getEnv('INTERNAL_SERVICE_TOKEN');
    if (!expected || !token || !safeEqualString(token, expected)) {
      throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Internal endpoint' });
    }
    return true;
  }
}

/** Throws when called without internal token (used by non-guard call sites). */
export function assertInternalToken(provided: string | undefined): void {
  const expected = requireEnv('INTERNAL_SERVICE_TOKEN');
  if (!provided || !safeEqualString(provided, expected)) {
    throw new ForbiddenException({ code: 'FORBIDDEN', message: 'Internal endpoint' });
  }
}
