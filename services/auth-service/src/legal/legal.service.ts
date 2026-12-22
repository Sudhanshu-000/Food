import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@ghar-ka-khana/database';
import {
  TERMS_AUDIENCES,
  termsAudienceForRole,
  type AcceptTermsInput,
  type LegalDocumentView,
  type LegalTermsResponse,
  type PublishLegalDocumentInput,
  type TermsAudience,
  type TermsStatusSummary,
} from '@ghar-ka-khana/shared-types';
import { ApiException, PrismaService } from '@ghar-ka-khana/service-kit';
import { DEFAULT_LEGAL_DOCUMENTS } from './legal.defaults';

interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class LegalService implements OnModuleInit {
  private readonly logger = new Logger(LegalService.name);

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.ensureDefaults();
    } catch (error) {
      this.logger.warn(`Could not seed default legal documents at startup: ${(error as Error).message}`);
    }
  }

  /** Creates version 1 of every audience's document if none exists yet. */
  async ensureDefaults(): Promise<void> {
    for (const doc of DEFAULT_LEGAL_DOCUMENTS) {
      const existing = await this.prisma.legalDocument.findFirst({
        where: { audience: doc.audience },
        orderBy: { version: 'desc' },
        select: { id: true, isActive: true },
      });
      if (!existing) {
        try {
          await this.prisma.legalDocument.create({
            data: {
              audience: doc.audience,
              version: 1,
              title: doc.title,
              summary: doc.summary,
              content: doc.content,
              isActive: true,
            },
          });
        } catch (error) {
          if ((error as { code?: string }).code !== 'P2002') throw error;
        }
        continue;
      }
      const active = await this.prisma.legalDocument.findFirst({
        where: { audience: doc.audience, isActive: true },
        select: { id: true },
      });
      if (!active) {
        await this.prisma.legalDocument.update({
          where: { id: existing.id },
          data: { isActive: true },
        });
      }
    }
  }

  private async activeDocument(audience: TermsAudience) {
    await this.ensureDefaults();
    const doc = await this.prisma.legalDocument.findFirst({
      where: { audience, isActive: true },
      orderBy: { version: 'desc' },
    });
    if (!doc) {
      throw ApiException.internal(`No active legal document configured for ${audience}`);
    }
    return doc;
  }

  private mapDocument(
    doc: Prisma.LegalDocumentGetPayload<{
      include: {
        publishedBy: { select: { id: true; name: true; email: true } };
        _count: { select: { acceptances: true } };
      };
    }>,
  ): LegalDocumentView {
    return {
      id: doc.id,
      audience: doc.audience,
      version: doc.version,
      title: doc.title,
      summary: doc.summary,
      content: doc.content,
      isActive: doc.isActive,
      effectiveAt: doc.effectiveAt.toISOString(),
      publishedAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
      publishedBy: doc.publishedBy ?? null,
      acceptanceCount: doc._count.acceptances,
    };
  }

  private adminInclude = {
    publishedBy: { select: { id: true, name: true, email: true } },
    _count: { select: { acceptances: true } },
  } satisfies Prisma.LegalDocumentInclude;

  /** Terms status for `nextStep` gating and `/auth/me`. */
  async termsStatus(userId: string, role: string): Promise<TermsStatusSummary> {
    const audience = termsAudienceForRole(role);
    const doc = await this.activeDocument(audience);
    const [currentAcceptance, latestAcceptance] = await Promise.all([
      this.prisma.termsAcceptance.findUnique({
        where: { userId_audience_version: { userId, audience, version: doc.version } },
        select: { id: true, acceptedAt: true },
      }),
      this.prisma.termsAcceptance.findFirst({
        where: { userId, audience },
        orderBy: { acceptedAt: 'desc' },
        select: { version: true, acceptedAt: true },
      }),
    ]);
    return {
      audience,
      accepted: Boolean(currentAcceptance),
      activeVersion: doc.version,
      acceptedVersion: currentAcceptance ? doc.version : latestAcceptance?.version ?? null,
      acceptedAt: (currentAcceptance?.acceptedAt ?? latestAcceptance?.acceptedAt ?? null)?.toISOString() ?? null,
      title: doc.title,
      documentId: doc.id,
    };
  }

  async hasAcceptedActive(userId: string, role: string): Promise<boolean> {
    const status = await this.termsStatus(userId, role);
    return status.accepted;
  }

  async getTermsForUser(
    userId: string,
    role: string,
    audience: TermsAudience,
  ): Promise<LegalTermsResponse> {
    // Users can read any audience's public terms, but only their own audience
    // affects their onboarding gate. Admins may inspect all audiences.
    if (role !== 'ADMIN' && role !== 'SUPER_ADMIN' && audience !== termsAudienceForRole(role)) {
      throw ApiException.forbidden('FORBIDDEN', 'You can only view terms for your own account type');
    }
    const doc = await this.activeDocument(audience);
    const [currentAcceptance, latestAcceptance] = await Promise.all([
      this.prisma.termsAcceptance.findUnique({
        where: { userId_audience_version: { userId, audience, version: doc.version } },
        select: { acceptedAt: true },
      }),
      this.prisma.termsAcceptance.findFirst({
        where: { userId, audience },
        orderBy: { acceptedAt: 'desc' },
        select: { version: true, acceptedAt: true },
      }),
    ]);
    return {
      audience: doc.audience,
      title: doc.title,
      summary: doc.summary,
      version: doc.version,
      content: doc.content,
      effectiveAt: doc.effectiveAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
      accepted: Boolean(currentAcceptance),
      acceptedVersion: currentAcceptance ? doc.version : latestAcceptance?.version ?? null,
      acceptedAt: (currentAcceptance?.acceptedAt ?? latestAcceptance?.acceptedAt ?? null)?.toISOString() ?? null,
      needsAcceptance: !currentAcceptance,
    };
  }

  async acceptTerms(
    userId: string,
    role: string,
    input: AcceptTermsInput,
    meta: RequestMeta,
  ): Promise<LegalTermsResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, status: true, deletedAt: true },
    });
    if (!user || user.deletedAt || user.status === 'DELETED') {
      throw ApiException.unauthorized('UNAUTHORIZED', 'Invalid account');
    }
    if (user.status === 'SUSPENDED') {
      throw ApiException.forbidden('ACCOUNT_SUSPENDED', 'Your account is suspended. Contact support.');
    }
    const expectedAudience = termsAudienceForRole(user.role ?? role);
    if (input.audience !== expectedAudience) {
      throw ApiException.forbidden('FORBIDDEN', 'Terms audience does not match your account type');
    }
    const doc = await this.activeDocument(input.audience);
    if (doc.version !== input.version) {
      throw ApiException.badRequest(
        'TERMS_VERSION_CHANGED',
        'Terms & Conditions update ho gaye hain. Naya version padhkar dobara accept karein.',
        { activeVersion: doc.version },
      );
    }

    const now = new Date();
    const ipAddress = meta.ipAddress?.slice(0, 64) ?? null;
    const userAgent = meta.userAgent?.slice(0, 300) ?? null;

    await this.prisma.termsAcceptance.upsert({
      where: { userId_audience_version: { userId, audience: input.audience, version: doc.version } },
      create: {
        userId,
        documentId: doc.id,
        audience: input.audience,
        version: doc.version,
        acceptedAt: now,
        ipAddress,
        userAgent,
      },
      update: { acceptedAt: now, ipAddress, userAgent },
    });

    return this.getTermsForUser(userId, user.role ?? role, input.audience);
  }

  async listDocuments(audience?: TermsAudience): Promise<LegalDocumentView[]> {
    await this.ensureDefaults();
    const rows = await this.prisma.legalDocument.findMany({
      where: audience ? { audience } : undefined,
      include: this.adminInclude,
      orderBy: [{ audience: 'asc' }, { version: 'desc' }],
      take: 200,
    });
    return rows.map((row) => this.mapDocument(row));
  }

  async publishDocument(
    adminId: string,
    input: PublishLegalDocumentInput,
  ): Promise<LegalDocumentView> {
    await this.ensureDefaults();
    const created = await this.prisma.$transaction(async (tx) => {
      const latest = await tx.legalDocument.findFirst({
        where: { audience: input.audience },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      const version = (latest?.version ?? 0) + 1;
      await tx.legalDocument.updateMany({
        where: { audience: input.audience, isActive: true },
        data: { isActive: false },
      });
      return tx.legalDocument.create({
        data: {
          audience: input.audience,
          version,
          title: input.title,
          summary: input.summary?.trim() ? input.summary.trim() : null,
          content: input.content,
          isActive: true,
          effectiveAt: new Date(),
          publishedById: adminId,
        },
        include: this.adminInclude,
      });
    });
    return this.mapDocument(created);
  }

  async activateDocument(adminId: string, documentId: string): Promise<LegalDocumentView> {
    const doc = await this.prisma.legalDocument.findUnique({ where: { id: documentId } });
    if (!doc) throw ApiException.notFound('NOT_FOUND', 'Legal document version not found');
    void adminId;
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.legalDocument.updateMany({
        where: { audience: doc.audience, isActive: true, NOT: { id: doc.id } },
        data: { isActive: false },
      });
      return tx.legalDocument.update({
        where: { id: doc.id },
        data: { isActive: true },
        include: this.adminInclude,
      });
    });
    return this.mapDocument(updated);
  }

  /** Used by tests/admin tooling. */
  async listAudiences(): Promise<readonly TermsAudience[]> {
    return TERMS_AUDIENCES;
  }
}
