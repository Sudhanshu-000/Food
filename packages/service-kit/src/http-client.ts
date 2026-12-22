import { HttpException } from '@nestjs/common';
import { GATEWAY_HEADERS } from '@ghar-ka-khana/shared-types';
import { getEnv } from './config';
import { errorCodeForStatus } from './envelope';

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface ServiceRequestOptions {
  method?: HttpMethod;
  path: string;
  body?: unknown;
  /** Forwarded as x-gkk-user-id for internal calls that act on behalf of a user. */
  userId?: string;
  role?: string;
  sessionId?: string;
  requestId?: string;
  timeoutMs?: number;
}

interface EnvelopeShape<T> {
  success?: boolean;
  data?: T;
  error?: { code?: string; message?: string; details?: unknown };
}

/**
 * Typed HTTP client for service-to-service calls. Always attaches the shared
 * internal token and unwraps the `{ success, data }` envelope, converting
 * upstream failures into Nest HttpExceptions with the original status/code.
 */
export class ServiceClient {
  constructor(private readonly baseUrl: string) {}

  private resolveUrl(path: string): string {
    const base = this.baseUrl.replace(/\/+$/, '');
    const suffix = path.startsWith('/') ? path : `/${path}`;
    return `${base}${suffix}`;
  }

  async request<T>(options: ServiceRequestOptions): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 10_000);
    try {
      const headers: Record<string, string> = {
        accept: 'application/json',
        [GATEWAY_HEADERS.INTERNAL_TOKEN]: getEnv('INTERNAL_SERVICE_TOKEN') ?? '',
      };
      if (options.body !== undefined) headers['content-type'] = 'application/json';
      if (options.userId) headers[GATEWAY_HEADERS.USER_ID] = options.userId;
      if (options.role) headers[GATEWAY_HEADERS.USER_ROLE] = options.role;
      if (options.sessionId) headers[GATEWAY_HEADERS.SESSION_ID] = options.sessionId;
      if (options.requestId) headers[GATEWAY_HEADERS.REQUEST_ID] = options.requestId;

      const response = await fetch(this.resolveUrl(options.path), {
        method: options.method ?? 'GET',
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });

      const text = await response.text();
      let parsed: unknown = null;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = null;
        }
      }
      const envelope = parsed as EnvelopeShape<T> | null;

      if (!response.ok) {
        const upstream = envelope?.error;
        throw new HttpException(
          {
            code: upstream?.code ?? errorCodeForStatus(response.status),
            message: upstream?.message ?? `Upstream service responded ${response.status}`,
            details: upstream?.details,
          },
          response.status,
        );
      }

      if (envelope && typeof envelope === 'object' && 'success' in envelope) {
        if (envelope.success) return envelope.data as T;
        throw new HttpException(
          {
            code: envelope.error?.code ?? 'INTERNAL_ERROR',
            message: envelope.error?.message ?? 'Upstream service error',
            details: envelope.error?.details,
          },
          502,
        );
      }
      return parsed as T;
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if ((error as Error).name === 'AbortError') {
        throw new HttpException(
          { code: 'GATEWAY_TIMEOUT', message: 'Upstream service timed out' },
          504,
        );
      }
      throw new HttpException(
        {
          code: 'SERVICE_UNAVAILABLE',
          message: `Unable to reach service at ${this.baseUrl}`,
        },
        503,
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  get<T>(path: string, options: Omit<ServiceRequestOptions, 'method' | 'path' | 'body'> = {}): Promise<T> {
    return this.request<T>({ ...options, method: 'GET', path });
  }

  post<T>(
    path: string,
    body: unknown,
    options: Omit<ServiceRequestOptions, 'method' | 'path' | 'body'> = {},
  ): Promise<T> {
    return this.request<T>({ ...options, method: 'POST', path, body });
  }

  patch<T>(
    path: string,
    body: unknown,
    options: Omit<ServiceRequestOptions, 'method' | 'path' | 'body'> = {},
  ): Promise<T> {
    return this.request<T>({ ...options, method: 'PATCH', path, body });
  }

  put<T>(
    path: string,
    body: unknown,
    options: Omit<ServiceRequestOptions, 'method' | 'path' | 'body'> = {},
  ): Promise<T> {
    return this.request<T>({ ...options, method: 'PUT', path, body });
  }

  delete<T>(path: string, options: Omit<ServiceRequestOptions, 'method' | 'path' | 'body'> = {}): Promise<T> {
    return this.request<T>({ ...options, method: 'DELETE', path });
  }
}
