import { PrismaClient } from '@prisma/client';

export type GkkPrismaClient = PrismaClient;

export interface CreatePrismaClientOptions {
  /** Override DATABASE_URL (e.g. read replica for analytics). */
  databaseUrl?: string;
  logQueries?: boolean;
}

/**
 * Create a configured PrismaClient. Services should call this once at bootstrap
 * and reuse the instance (Prisma manages its own connection pool).
 *
 * Note: uses `DATABASE_URL` (Supabase PgBouncer pooler on port 6543 for runtime)
 * and `DIRECT_URL` (port 5432) automatically for migrations via the datasource.
 */
export function createPrismaClient(options: CreatePrismaClientOptions = {}): PrismaClient {
  const { databaseUrl, logQueries = false } = options;

  const log: Array<{ emit: 'stdout' | 'event'; level: 'query' | 'info' | 'warn' | 'error' }> = [
    { emit: 'stdout', level: 'warn' },
    { emit: 'stdout', level: 'error' },
  ];
  if (logQueries) {
    log.push({ emit: 'stdout', level: 'query' });
  }

  return new PrismaClient({
    log,
    ...(databaseUrl ? { datasources: { db: { url: databaseUrl } } } : {}),
  });
}

/**
 * Singleton accessor. Prevents exhausting Supabase connections during NestJS
 * hot-reload or serverless invocations.
 */
const globalForPrisma = globalThis as unknown as { __gkkPrisma?: PrismaClient };

export function getPrismaClient(options: CreatePrismaClientOptions = {}): PrismaClient {
  if (!globalForPrisma.__gkkPrisma) {
    globalForPrisma.__gkkPrisma = createPrismaClient(options);
  }
  return globalForPrisma.__gkkPrisma;
}
