import * as SecureStore from 'expo-secure-store';

const ACCESS_KEY = 'gkk_access_token';
const REFRESH_KEY = 'gkk_refresh_token';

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
}

let accessToken: string | null = null;
let refreshToken: string | null = null;

function apiBase(): string {
  return (process.env.EXPO_PUBLIC_API_GATEWAY_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
}

export async function loadStoredTokens(): Promise<void> {
  try {
    accessToken = await SecureStore.getItemAsync(ACCESS_KEY);
    refreshToken = await SecureStore.getItemAsync(REFRESH_KEY);
  } catch {
    accessToken = null;
    refreshToken = null;
  }
}

export async function saveTokens(tokens: { accessToken: string; refreshToken?: string }): Promise<void> {
  accessToken = tokens.accessToken;
  if (tokens.refreshToken) refreshToken = tokens.refreshToken;
  try {
    await SecureStore.setItemAsync(ACCESS_KEY, accessToken);
    if (refreshToken) await SecureStore.setItemAsync(REFRESH_KEY, refreshToken);
  } catch {
    // Token remains in memory even if secure storage is unavailable.
  }
}

export async function clearTokens(): Promise<void> {
  accessToken = null;
  refreshToken = null;
  try {
    await SecureStore.deleteItemAsync(ACCESS_KEY);
    await SecureStore.deleteItemAsync(REFRESH_KEY);
  } catch {
    // ignore
  }
}

export function getRefreshToken(): string | null {
  return refreshToken;
}

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  silent?: boolean;
  skipAuth?: boolean;
  retryOnUnauthorized?: boolean;
}

async function refreshAccessToken(): Promise<boolean> {
  if (!refreshToken) return false;
  try {
    const response = await fetch(`${apiBase()}/auth/refresh`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    const parsed = (await response.json().catch(() => null)) as Envelope<{
      tokens?: { accessToken: string };
      refreshToken?: string;
    }> | null;
    const data = parsed?.data;
    if (!response.ok || !data?.tokens?.accessToken) return false;
    await saveTokens({ accessToken: data.tokens.accessToken, refreshToken: data.refreshToken });
    return true;
  } catch {
    return false;
  }
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const {
    body,
    headers,
    silent,
    skipAuth,
    retryOnUnauthorized = true,
    ...rest
  } = options;
  const url = `${apiBase()}${path.startsWith('/') ? path : `/${path}`}`;
  let response: Response;
  try {
    response = await fetch(url, {
      ...rest,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(accessToken && !skipAuth ? { authorization: `Bearer ${accessToken}` } : {}),
        ...(headers ?? {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    if (silent) return null as T;
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Cannot reach the server. Check the API URL and your internet connection.',
    );
  }

  if (response.status === 401 && retryOnUnauthorized && !skipAuth && refreshToken) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      return apiFetch<T>(path, { ...options, retryOnUnauthorized: false });
    }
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
    if (error) throw new ApiError(response.status, error.code, error.message, error.details);
    throw new ApiError(
      response.status,
      response.status === 429 ? 'RATE_LIMITED' : 'REQUEST_FAILED',
      response.status === 429
        ? 'Too many attempts. Please wait a moment and try again.'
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
  get: <T>(path: string, options?: RequestOptions) =>
    apiFetch<T>(path, { ...options, method: 'GET' }),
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
