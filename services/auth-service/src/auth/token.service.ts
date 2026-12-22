import { Injectable } from '@nestjs/common';
import type { AuthTokens, UserRole } from '@ghar-ka-khana/shared-types';
import {
  addSeconds,
  ApiException,
  getEnv,
  parseDurationSeconds,
  PrismaService,
  randomToken,
  RedisService,
  requireEnv,
  sha256Hex,
} from '@ghar-ka-khana/service-kit';
import jwt from 'jsonwebtoken';

export interface SessionMeta {
  userAgent?: string;
  ipAddress?: string;
}

export interface IssuedSession {
  sessionId: string;
  tokens: AuthTokens;
  refreshToken: string;
}

// Allow a tiny clock-skew buffer before a refresh token is considered expired.
const MAX_ACTIVE_SESSIONS_PER_USER = 20;

@Injectable()
export class TokenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  private accessSecret(): string {
    return requireEnv('JWT_ACCESS_SECRET');
  }

  private accessTtlSeconds(): number {
    return parseDurationSeconds(getEnv('JWT_ACCESS_EXPIRES_IN'), 900);
  }

  private refreshTtlSeconds(): number {
    return parseDurationSeconds(getEnv('JWT_REFRESH_EXPIRES_IN'), 30 * 86_400);
  }

  private signAccessToken(userId: string, role: UserRole, sessionId: string): string {
    return jwt.sign({ sub: userId, role, sid: sessionId, typ: 'access' }, this.accessSecret(), {
      expiresIn: this.accessTtlSeconds(),
      issuer: getEnv('JWT_ISSUER'),
      audience: getEnv('JWT_AUDIENCE'),
    });
  }

  private buildTokens(userId: string, role: UserRole, sessionId: string): AuthTokens {
    return {
      accessToken: this.signAccessToken(userId, role, sessionId),
      expiresIn: this.accessTtlSeconds(),
      tokenType: 'Bearer',
    };
  }

  async createSession(
    user: { id: string; role: UserRole },
    meta: SessionMeta,
  ): Promise<IssuedSession> {
    const refreshToken = randomToken(48);
    const refreshTokenHash = sha256Hex(refreshToken);
    const expiresAt = addSeconds(new Date(), this.refreshTtlSeconds());

    const session = await this.prisma.session.create({
      data: {
        userId: user.id,
        refreshTokenHash,
        userAgent: meta.userAgent?.slice(0, 300) ?? null,
        ipAddress: meta.ipAddress?.slice(0, 64) ?? null,
        expiresAt,
      },
    });

    // Keep the newest sessions only (oldest revoked) to bound session table growth.
    const activeSessions = await this.prisma.session.findMany({
      where: { userId: user.id, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    if (activeSessions.length > MAX_ACTIVE_SESSIONS_PER_USER) {
      const staleIds = activeSessions.slice(MAX_ACTIVE_SESSIONS_PER_USER).map((s) => s.id);
      await this.revokeSessions(staleIds);
    }

    return {
      sessionId: session.id,
      refreshToken,
      tokens: this.buildTokens(user.id, user.role, session.id),
    };
  }

  async rotate(
    refreshToken: string,
    meta: SessionMeta,
  ): Promise<{ userId: string; session: IssuedSession }> {
    const tokenHash = sha256Hex(refreshToken);
    const existing = await this.prisma.session.findUnique({
      where: { refreshTokenHash: tokenHash },
      include: { user: { select: { id: true, role: true, status: true, deletedAt: true } } },
    });

    if (!existing || existing.revokedAt || existing.expiresAt.getTime() <= Date.now()) {
      throw ApiException.unauthorized('UNAUTHORIZED', 'Invalid or expired refresh token');
    }
    const user = existing.user;
    if (user.deletedAt || ['SUSPENDED', 'DELETED'].includes(user.status)) {
      await this.revokeSession(existing.id);
      throw ApiException.unauthorized('UNAUTHORIZED', 'Session is no longer valid');
    }

    const newRefreshToken = randomToken(48);
    const newHash = sha256Hex(newRefreshToken);
    const expiresAt = addSeconds(new Date(), this.refreshTtlSeconds());

    const newSession = await this.prisma.$transaction(async (tx) => {
      // Rotation is single-use: only one concurrent refresh can revoke the old session.
      const revoked = await tx.session.updateMany({
        where: { id: existing.id, revokedAt: null },
        data: { revokedAt: new Date(), replacedByHash: newHash },
      });
      if (revoked.count !== 1) {
        throw ApiException.unauthorized('UNAUTHORIZED', 'Refresh token has already been used');
      }
      return tx.session.create({
        data: {
          userId: user.id,
          refreshTokenHash: newHash,
          userAgent: meta.userAgent?.slice(0, 300) ?? existing.userAgent,
          ipAddress: meta.ipAddress?.slice(0, 64) ?? existing.ipAddress,
          expiresAt,
        },
      });
    });

    return {
      userId: user.id,
      session: {
        sessionId: newSession.id,
        refreshToken: newRefreshToken,
        tokens: this.buildTokens(user.id, user.role, newSession.id),
      },
    };
  }

  /** Marks a session revoked in DB and denylists its access token in Redis. */
  async revokeSession(sessionId: string): Promise<void> {
    await this.prisma.session
      .updateMany({ where: { id: sessionId, revokedAt: null }, data: { revokedAt: new Date() } })
      .catch(() => undefined);
    await this.markAccessDenied(sessionId);
  }

  async revokeSessions(sessionIds: string[]): Promise<void> {
    if (sessionIds.length === 0) return;
    await this.prisma.session
      .updateMany({ where: { id: { in: sessionIds }, revokedAt: null }, data: { revokedAt: new Date() } })
      .catch(() => undefined);
    await Promise.all(sessionIds.map((id) => this.markAccessDenied(id)));
  }

  async revokeAllForUser(userId: string, exceptSessionId?: string): Promise<void> {
    const sessions = await this.prisma.session.findMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
      },
      select: { id: true },
    });
    await this.revokeSessions(sessions.map((s) => s.id));
  }

  async revokeByRefreshToken(refreshToken: string): Promise<void> {
    const session = await this.prisma.session.findUnique({
      where: { refreshTokenHash: sha256Hex(refreshToken) },
      select: { id: true },
    });
    if (session) await this.revokeSession(session.id);
  }

  private async markAccessDenied(sessionId: string): Promise<void> {
    try {
      // Access tokens live for accessTtlSeconds; deny-list slightly longer.
      await this.redis.set(`session:revoked:${sessionId}`, '1', this.accessTtlSeconds() + 60);
    } catch {
      // DB revokedAt still protects refresh; access tokens naturally expire.
    }
  }
}
