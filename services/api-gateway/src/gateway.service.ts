import {
  Injectable,
  Logger,
  OnApplicationShutdown,
} from '@nestjs/common';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { createProxyMiddleware, type Options } from 'http-proxy-middleware';
import jwt from 'jsonwebtoken';
import { Server as SocketIOServer, type Socket } from 'socket.io';
import type { Server as HttpServer } from 'node:http';
import { GATEWAY_HEADERS, type UserRole } from '@ghar-ka-khana/shared-types';
import { getEnv, getEnvNumber, RedisService, ServiceClient, servicePort } from '@ghar-ka-khana/service-kit';
import { matchRoute, type ServiceKey } from './routes';

interface AccessTokenPayload extends jwt.JwtPayload {
  sub: string;
  role: UserRole;
  sid: string;
  typ: string;
}

interface SocketUser {
  userId: string;
  role: UserRole;
  sessionId: string;
}

const ROOM_PATTERN = /^(user|order|seller|riders|custom-meal|custom-meals)(:[A-Za-z0-9-]+)?$/;

function serviceUrl(key: ServiceKey): string {
  switch (key) {
    case 'auth':
      return getEnv('AUTH_SERVICE_URL') ?? `http://127.0.0.1:${servicePort('AUTH_SERVICE_PORT', 4001)}`;
    case 'location':
      return getEnv('LOCATION_SERVICE_URL') ?? `http://127.0.0.1:${servicePort('LOCATION_SERVICE_PORT', 4002)}`;
    case 'order':
      return getEnv('ORDER_SERVICE_URL') ?? `http://127.0.0.1:${servicePort('ORDER_SERVICE_PORT', 4003)}`;
    case 'payment':
      return (
        getEnv('PAYMENT_COUPON_SERVICE_URL') ??
        `http://127.0.0.1:${servicePort('PAYMENT_COUPON_SERVICE_PORT', 4004)}`
      );
    case 'uiConfig':
      return getEnv('UI_CONFIG_SERVICE_URL') ?? `http://127.0.0.1:${servicePort('UI_CONFIG_SERVICE_PORT', 4005)}`;
  }
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) out[key] = decodeURIComponent(value);
  }
  return out;
}

function sendJson(
  res: Response,
  status: number,
  payload: Record<string, unknown>,
  extraHeaders: Record<string, string> = {},
): void {
  if (res.headersSent) return;
  res.status(status);
  for (const [key, value] of Object.entries(extraHeaders)) res.setHeader(key, value);
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  extraHeaders: Record<string, string> = {},
): void {
  sendJson(
    res,
    status,
    { success: false, error: { code, message }, meta: { requestId: res.getHeader('x-request-id') ?? null } },
    extraHeaders,
  );
}

@Injectable()
export class GatewayService implements OnApplicationShutdown {
  private readonly logger = new Logger(GatewayService.name);
  private readonly proxies = new Map<ServiceKey, RequestHandler>();
  private io: SocketIOServer | null = null;
  private readonly allowedOrigins: string[];
  private readonly orderClient: ServiceClient;
  private readonly locationClient: ServiceClient;

  constructor(private readonly redis: RedisService) {
    this.allowedOrigins = (getEnv('CORS_ORIGINS') ?? '')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);
    this.orderClient = new ServiceClient(serviceUrl('order'));
    this.locationClient = new ServiceClient(serviceUrl('location'));

    const keys: ServiceKey[] = ['auth', 'location', 'order', 'payment', 'uiConfig'];
    for (const key of keys) {
      const options: Options = {
        target: serviceUrl(key),
        changeOrigin: true,
        xfwd: true,
        ws: false,
        proxyTimeout: 30_000,
        timeout: 30_000,
        on: {
          proxyReq: (proxyReq, req) => {
            // Never let client-supplied identity headers survive; middleware already stripped them.
            const requestId = req.headers[GATEWAY_HEADERS.REQUEST_ID.toLowerCase()];
            if (typeof requestId === 'string') {
              proxyReq.setHeader(GATEWAY_HEADERS.REQUEST_ID, requestId);
            }
          },
          error: (error, _req, res) => {
            this.logger.warn(`Proxy error for ${key}: ${error.message}`);
            const response = res as Response;
            if (typeof (response as { writeHead?: unknown }).writeHead === 'function') {
              sendError(response, 502, 'BAD_GATEWAY', `Service ${key} is temporarily unavailable`);
            }
          },
        },
      };
      this.proxies.set(key, createProxyMiddleware(options));
    }
  }

  /** Builds the Express middleware that fronts every microservice. */
  createMiddleware(): RequestHandler {
    return (req: Request, res: Response, next: NextFunction): void => {
      const path = (req.path || '/').replace(/\/+$/, '') || '/';
      // Gateway-local Nest routes (/health, /internal/broadcast) are handled after this middleware.
      if (path === '/health' || path === '/internal/broadcast') {
        next();
        return;
      }
      void this.handle(req, res, path).catch((error: unknown) => {
        this.logger.error(`Gateway failure on ${req.method} ${path}: ${(error as Error).message}`);
        sendError(res, 500, 'INTERNAL_ERROR', 'Unexpected gateway error');
      });
    };
  }

  private applyCors(req: Request, res: Response): void {
    const origin = req.headers.origin;
    if (!origin) return;
    const isAllowed =
      this.allowedOrigins.length === 0 ||
      this.allowedOrigins.includes(origin) ||
      this.allowedOrigins.includes('*');
    if (!isAllowed) return;
    res.setHeader('access-control-allow-origin', origin);
    res.setHeader('vary', 'Origin');
    res.setHeader('access-control-allow-credentials', 'true');
    res.setHeader('access-control-allow-methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
    res.setHeader(
      'access-control-allow-headers',
      'content-type,authorization,x-gkk-request-id,idempotency-key,x-razorpay-signature',
    );
    res.setHeader('access-control-expose-headers', 'x-request-id,set-cookie');
    res.setHeader('access-control-max-age', '600');
  }

  private async handle(req: Request, res: Response, path: string): Promise<void> {
    this.applyCors(req, res);
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    // Strip any client-supplied internal/identity headers (header spoofing defence).
    for (const headerName of Object.keys(req.headers)) {
      if (headerName.toLowerCase().startsWith('x-gkk-')) delete req.headers[headerName];
    }
    const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    req.headers[GATEWAY_HEADERS.REQUEST_ID.toLowerCase()] = requestId;
    res.setHeader('x-request-id', requestId);

    // Internal endpoints are never reachable from the public internet.
    if (path === '/internal' || path.startsWith('/internal/')) {
      sendError(res, 404, 'NOT_FOUND', 'Route not found');
      return;
    }

    const route = matchRoute(req.method, path);
    if (!route) {
      sendError(res, 404, 'NOT_FOUND', 'Route not found');
      return;
    }

    if (!(await this.enforceRateLimit(req, res, route.id))) return;

    if (!route.public) {
      const user = await this.authenticate(req, res, route.roles);
      if (!user) return;
      req.headers[GATEWAY_HEADERS.USER_ID.toLowerCase()] = user.userId;
      req.headers[GATEWAY_HEADERS.USER_ROLE.toLowerCase()] = user.role;
      req.headers[GATEWAY_HEADERS.SESSION_ID.toLowerCase()] = user.sessionId;
    }

    const proxy = this.proxies.get(route.service);
    if (!proxy) {
      sendError(res, 500, 'INTERNAL_ERROR', 'Route misconfigured');
      return;
    }
    proxy(req, res, () => {
      sendError(res, 502, 'BAD_GATEWAY', 'Upstream service did not respond');
    });
  }

  private async enforceRateLimit(req: Request, res: Response, routeId: string): Promise<boolean> {
    const isSensitiveAuth = routeId.startsWith('auth:') && routeId !== 'auth:logout';
    const windowSeconds = getEnvNumber('GATEWAY_RATE_LIMIT_WINDOW_SECONDS', 60);
    const max = isSensitiveAuth
      ? getEnvNumber('AUTH_RATE_LIMIT_MAX', 30)
      : getEnvNumber('GATEWAY_RATE_LIMIT_MAX', 180);
    const forwarded = req.headers['x-forwarded-for'];
    const ip =
      (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim() ||
      req.ip ||
      req.socket.remoteAddress ||
      'unknown';
    try {
      const { count, ttlSeconds } = await this.redis.incrWithTtl(
        `rl:${isSensitiveAuth ? 'auth' : 'api'}:${ip}:${routeId}`,
        windowSeconds,
      );
      res.setHeader('x-ratelimit-limit', String(max));
      res.setHeader('x-ratelimit-remaining', String(Math.max(0, max - count)));
      if (count > max) {
        sendError(res, 429, 'RATE_LIMITED', 'Too many requests. Please try again shortly.', {
          'retry-after': String(ttlSeconds),
        });
        return false;
      }
    } catch (error) {
      this.logger.warn(`Rate limiter unavailable: ${(error as Error).message}`);
    }
    return true;
  }

  private async authenticate(
    req: Request,
    res: Response,
    requiredRoles?: UserRole[],
  ): Promise<SocketUser | null> {
    const header = req.headers.authorization;
    const bearer = typeof header === 'string' && header.toLowerCase().startsWith('bearer ')
      ? header.slice(7).trim()
      : null;
    const cookies = parseCookies(req.headers.cookie);
    const token = bearer || cookies[getEnv('ACCESS_COOKIE_NAME') ?? 'gkk_access_token'];
    if (!token) {
      sendError(res, 401, 'UNAUTHORIZED', 'Authentication required');
      return null;
    }
    const user = await this.verifyAccessToken(token);
    if (!user) {
      sendError(res, 401, 'UNAUTHORIZED', 'Session expired or invalid. Please log in again.');
      return null;
    }
    if (requiredRoles && requiredRoles.length > 0 && !requiredRoles.includes(user.role)) {
      sendError(res, 403, 'FORBIDDEN', 'You do not have permission to perform this action');
      return null;
    }
    return user;
  }

  private async verifyAccessToken(token: string): Promise<SocketUser | null> {
    try {
      const secret = getEnv('JWT_ACCESS_SECRET');
      if (!secret) return null;
      const payload = jwt.verify(token, secret, { algorithms: ['HS256'] }) as AccessTokenPayload;
      if (payload.typ !== 'access' || !payload.sub || !payload.role || !payload.sid) return null;
      const revoked = await this.redis.exists(`session:revoked:${payload.sid}`);
      if (revoked) return null;
      return { userId: payload.sub, role: payload.role, sessionId: payload.sid };
    } catch {
      return null;
    }
  }

  /** Attach the Socket.IO realtime server at /ws to the HTTP server. */
  attachRealtime(httpServer: HttpServer): void {
    const io = new SocketIOServer(httpServer, {
      path: '/ws',
      serveClient: false,
      cors: { origin: true, credentials: true },
    });
    this.io = io;

    io.use(async (socket, next) => {
      try {
        const authToken = socket.handshake.auth?.token as string | undefined;
        const cookies = parseCookies(socket.handshake.headers.cookie);
        const token = authToken || cookies[getEnv('ACCESS_COOKIE_NAME') ?? 'gkk_access_token'];
        if (!token) return next(new Error('UNAUTHORIZED'));
        const user = await this.verifyAccessToken(token);
        if (!user) return next(new Error('UNAUTHORIZED'));
        socket.data.user = user;
        return next();
      } catch {
        return next(new Error('UNAUTHORIZED'));
      }
    });

    io.on('connection', (socket: Socket) => {
      const user = socket.data.user as SocketUser;
      void socket.join(`user:${user.userId}`);
      if (user.role === 'DELIVERY_PARTNER') void socket.join('riders:available');
      if (user.role === 'CUSTOMER') void socket.join('custom-meals');

      socket.on('order:subscribe', async (payload: unknown, ack?: (res: unknown) => void) => {
        try {
          const orderId = typeof payload === 'string' ? payload : (payload as { orderId?: string })?.orderId;
          if (!orderId || !/^[0-9a-f-]{36}$/i.test(orderId)) {
            ack?.({ ok: false, error: 'VALIDATION_ERROR' });
            return;
          }
          const access = await this.orderClient.get<{ allowed: boolean }>(
            `/internal/orders/${orderId}/access`,
            { userId: user.userId, role: user.role, sessionId: user.sessionId, timeoutMs: 4_000 },
          );
          if (!access.allowed) {
            ack?.({ ok: false, error: 'FORBIDDEN' });
            return;
          }
          await socket.join(`order:${orderId}`);
          ack?.({ ok: true, room: `order:${orderId}` });
        } catch (error) {
          this.logger.warn(`order:subscribe failed: ${(error as Error).message}`);
          ack?.({ ok: false, error: 'UNAVAILABLE' });
        }
      });

      socket.on('order:unsubscribe', async (payload: unknown) => {
        const orderId = typeof payload === 'string' ? payload : (payload as { orderId?: string })?.orderId;
        if (orderId) await socket.leave(`order:${orderId}`);
      });

      socket.on('rider:location', async (payload: unknown, ack?: (res: unknown) => void) => {
        try {
          if (user.role !== 'DELIVERY_PARTNER') {
            ack?.({ ok: false, error: 'FORBIDDEN' });
            return;
          }
          const input = payload as {
            orderId?: string;
            latitude?: number;
            longitude?: number;
            accuracyMeters?: number;
            heading?: number;
            speedKph?: number;
          };
          if (
            typeof input?.latitude !== 'number' ||
            typeof input?.longitude !== 'number' ||
            Math.abs(input.latitude) > 90 ||
            Math.abs(input.longitude) > 180
          ) {
            ack?.({ ok: false, error: 'VALIDATION_ERROR' });
            return;
          }
          await this.locationClient.post(
            '/internal/location/riders/ping',
            {
              userId: user.userId,
              latitude: input.latitude,
              longitude: input.longitude,
              ...(input.accuracyMeters !== undefined ? { accuracyMeters: input.accuracyMeters } : {}),
              ...(input.heading !== undefined ? { heading: input.heading } : {}),
              ...(input.speedKph !== undefined ? { speedKph: input.speedKph } : {}),
            },
            { userId: user.userId, role: user.role, sessionId: user.sessionId, timeoutMs: 4_000 },
          );
          if (input.orderId) {
            const access = await this.orderClient
              .get<{ allowed: boolean }>(`/internal/orders/${input.orderId}/access`, {
                userId: user.userId,
                role: user.role,
                sessionId: user.sessionId,
                timeoutMs: 4_000,
              })
              .catch(() => ({ allowed: false }));
            if (access.allowed) {
              io.to(`order:${input.orderId}`).emit('rider:location', {
                orderId: input.orderId,
                latitude: input.latitude,
                longitude: input.longitude,
                heading: input.heading ?? null,
                speedKph: input.speedKph ?? null,
                at: new Date().toISOString(),
              });
            }
          }
          ack?.({ ok: true });
        } catch (error) {
          this.logger.warn(`rider:location failed: ${(error as Error).message}`);
          ack?.({ ok: false, error: 'UNAVAILABLE' });
        }
      });
    });

    this.logger.log('Socket.IO realtime server attached at /ws');
  }

  broadcast(rooms: string[], event: string, data: Record<string, unknown>): { emitted: number } {
    const validRooms = rooms.filter((room) => ROOM_PATTERN.test(room));
    if (!validRooms.length || !this.io) return { emitted: 0 };
    this.io.to(validRooms).emit(event, data);
    return { emitted: validRooms.length };
  }

  onApplicationShutdown(): void {
    if (this.io) {
      this.io.close();
      this.io = null;
    }
  }
}
