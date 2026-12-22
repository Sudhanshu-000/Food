import { createParamDecorator, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { GATEWAY_HEADERS, type UserRole } from '@ghar-ka-khana/shared-types';

export interface GatewayUser {
  id: string;
  role: UserRole;
  sessionId?: string;
  requestId?: string;
}

export interface GatewayRequest {
  headers: Record<string, string | string[] | undefined>;
  requestId?: string;
  rawBody?: Buffer;
}

function headerValue(req: GatewayRequest, name: string): string | undefined {
  const value = req.headers[name.toLowerCase()];
  if (Array.isArray(value)) return value[0];
  return value;
}

export function gatewayUserFromRequest(req: GatewayRequest): GatewayUser | undefined {
  const id = headerValue(req, GATEWAY_HEADERS.USER_ID);
  const role = headerValue(req, GATEWAY_HEADERS.USER_ROLE) as UserRole | undefined;
  if (!id || !role) return undefined;
  return {
    id,
    role,
    sessionId: headerValue(req, GATEWAY_HEADERS.SESSION_ID),
    requestId: headerValue(req, GATEWAY_HEADERS.REQUEST_ID),
  };
}

/** Injects the authenticated user forwarded by the API gateway. */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): GatewayUser => {
  const req = ctx.switchToHttp().getRequest<GatewayRequest>();
  const user = gatewayUserFromRequest(req);
  if (!user) {
    throw new UnauthorizedException({
      code: 'UNAUTHORIZED',
      message: 'Missing authenticated user context',
    });
  }
  return user;
});

export const RequestId = createParamDecorator((_data: unknown, ctx: ExecutionContext): string | undefined => {
  const req = ctx.switchToHttp().getRequest<GatewayRequest>();
  return headerValue(req, GATEWAY_HEADERS.REQUEST_ID) ?? req.requestId;
});
