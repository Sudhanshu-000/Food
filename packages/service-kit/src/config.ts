export function getEnv(name: string): string | undefined {
  const value = process.env[name];
  return value === undefined || value === '' ? undefined : value;
}

export function requireEnv(name: string): string {
  const value = getEnv(name);
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getEnvNumber(name: string, fallback: number): number {
  const raw = getEnv(name);
  if (raw === undefined) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function getEnvBool(name: string, fallback: boolean): boolean {
  const raw = getEnv(name);
  if (raw === undefined) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(raw.trim().toLowerCase());
}

export function getEnvList(name: string, separator = ','): string[] {
  const raw = getEnv(name);
  if (!raw) return [];
  return raw
    .split(separator)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

export function servicePort(envName: string, fallback: number): number {
  return getEnvNumber(envName, fallback);
}

export const NODE_ENV = (): string => getEnv('NODE_ENV') ?? 'development';
export const IS_PRODUCTION = (): boolean => NODE_ENV() === 'production';
