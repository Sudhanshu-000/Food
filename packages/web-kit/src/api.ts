export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface Envelope<T> {
  success?: boolean;
  data?: T;
  error?: ApiErrorBody;
  meta?: Record<string, unknown>;
}

function apiBase(): string {
  // Default `/api` is rewritten to the NestJS API gateway by Next.js (same-origin,
  // so HTTP-only auth cookies work without any CORS hassle).
  const raw = process.env.NEXT_PUBLIC_API_BASE_URL || '/api';
  return raw.replace(/\/+$/, '');
}

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  /** Skip throwing on non-2xx and return null instead (used for silent session probes). */
  silent?: boolean;
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, headers, silent, ...rest } = options;
  const url = `${apiBase()}${path.startsWith('/') ? path : `/${path}`}`;
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(url, {
      ...rest,
      credentials: 'include',
      headers: {
        ...(isFormData ? {} : { 'content-type': 'application/json' }),
        ...(headers ?? {}),
      },
      ...(body !== undefined
        ? { body: isFormData ? (body as FormData) : JSON.stringify(body) }
        : {}),
    });
  } catch {
    if (silent) return null as T;
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your internet connection and try again.');
  }

  let parsed: Envelope<T> | null = null;
  const text = await response.text();
  if (text) {
    try {
      parsed = JSON.parse(text) as Envelope<T>;
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    if (silent) return null as T;
    const error = parsed?.error;
    if (error) {
      throw new ApiError(response.status, error.code, error.message, error.details);
    }
    throw new ApiError(
      response.status,
      response.status === 429 ? 'RATE_LIMITED' : 'REQUEST_FAILED',
      response.status === 429
        ? 'Too many attempts. Please wait a moment and try again.'
        : response.status >= 500
          ? 'Server is temporarily unavailable. Please try again shortly.'
          : `Request failed (${response.status})`,
    );
  }

  if (parsed && parsed.success === false && parsed.error) {
    if (silent) return null as T;
    throw new ApiError(response.status, parsed.error.code, parsed.error.message, parsed.error.details);
  }
  if (parsed && 'data' in parsed) return parsed.data as T;
  return parsed as unknown as T;
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => apiFetch<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiFetch<T>(path, { ...options, method: 'POST', body: body ?? {} }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiFetch<T>(path, { ...options, method: 'PATCH', body: body ?? {} }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiFetch<T>(path, { ...options, method: 'PUT', body: body ?? {} }),
  delete: <T>(path: string, options?: RequestOptions) =>
    apiFetch<T>(path, { ...options, method: 'DELETE' }),
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}
