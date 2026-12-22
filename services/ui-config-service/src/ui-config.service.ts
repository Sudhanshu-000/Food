import { Injectable } from '@nestjs/common';
import { Prisma } from '@ghar-ka-khana/database';
import {
  defaultSduiConfig,
  type SduiConfigResponse,
  type UIBanner,
  type UICategory,
  type UITheme,
  type UISection,
  type UIAnnouncement,
  type UIPlatform,
} from '@ghar-ka-khana/shared-types';
import { ApiException, PrismaService, sha256Hex } from '@ghar-ka-khana/service-kit';

type UIConfigRow = Prisma.UIConfigGetPayload<Record<string, never>>;

function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10));
  const pb = b.split('.').map((n) => Number.parseInt(n, 10));
  for (let i = 0; i < 3; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

@Injectable()
export class UiConfigService {
  constructor(private readonly prisma: PrismaService) {}

  private buildResponse(row: UIConfigRow, appVersion?: string): SduiConfigResponse {
    const payload = {
      theme: row.theme as unknown as UITheme,
      banners: (row.banners as unknown as UIBanner[]) ?? [],
      featuredCategories: (row.featuredCategories as unknown as UICategory[]) ?? [],
      announcement: (row.announcement as unknown as UIAnnouncement | null) ?? null,
      sections: (row.sections as unknown as UISection[]) ?? [],
      homeLayout: row.homeLayout ?? undefined,
      minAppVersion: row.minAppVersion,
    };
    const checksum = sha256Hex(
      JSON.stringify({
        platform: row.platform,
        version: row.version,
        ...payload,
      }),
    );
    const forceUpdate =
      Boolean(appVersion && row.minAppVersion) && compareSemver(appVersion as string, row.minAppVersion as string) < 0;
    return {
      platform: row.platform,
      version: row.version,
      checksum,
      updatedAt: (row.publishedAt ?? row.updatedAt).toISOString(),
      ...payload,
      ...(forceUpdate ? { forceUpdate: true } : {}),
    };
  }

  async getActive(platform: UIPlatform, appVersion?: string): Promise<SduiConfigResponse> {
    const row = await this.prisma.uIConfig.findFirst({
      where: { platform, isActive: true },
      orderBy: { version: 'desc' },
    });
    if (row) return this.buildResponse(row, appVersion);

    const fallback = defaultSduiConfig(platform);
    const checksum = sha256Hex(JSON.stringify(fallback));
    return {
      ...fallback,
      theme: { ...fallback.theme, backgroundColor: fallback.theme.backgroundColor ?? '#FFFFFF', textColor: fallback.theme.textColor ?? '#111827' },
      checksum,
      updatedAt: new Date().toISOString(),
    };
  }

  async list(platform?: UIPlatform) {
    const rows = await this.prisma.uIConfig.findMany({
      where: platform ? { platform } : undefined,
      orderBy: [{ platform: 'asc' }, { version: 'desc' }],
      take: 100,
    });
    return rows.map((row) => ({
      id: row.id,
      ...this.buildResponse(row),
      isActive: row.isActive,
      createdAt: row.createdAt,
    }));
  }

  async publish(adminId: string, input: { platform: UIPlatform } & Record<string, unknown>) {
    const { platform, ...payload } = input;
    const theme = payload.theme;
    const banners = payload.banners ?? [];
    const featuredCategories = payload.featuredCategories ?? [];
    const announcement = payload.announcement;
    const sections = payload.sections ?? [];
    const homeLayout = payload.homeLayout;
    const minAppVersion = (payload.minAppVersion as string | undefined) ?? null;

    const created = await this.prisma.$transaction(async (tx) => {
      const latest = await tx.uIConfig.findFirst({
        where: { platform },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      const version = (latest?.version ?? 0) + 1;
      await tx.uIConfig.updateMany({ where: { platform, isActive: true }, data: { isActive: false } });
      return tx.uIConfig.create({
        data: {
          platform,
          version,
          isActive: true,
          theme: theme as Prisma.InputJsonValue,
          banners: banners as Prisma.InputJsonValue,
          featuredCategories: featuredCategories as Prisma.InputJsonValue,
          ...(announcement !== undefined && announcement !== null
            ? { announcement: announcement as Prisma.InputJsonValue }
            : {}),
          sections: sections as Prisma.InputJsonValue,
          ...(homeLayout !== undefined ? { homeLayout: homeLayout as Prisma.InputJsonValue } : {}),
          minAppVersion,
          updatedById: adminId,
          publishedAt: new Date(),
        },
      });
    });

    return { id: created.id, isActive: created.isActive, ...this.buildResponse(created) };
  }

  async activate(adminId: string, configId: string) {
    const target = await this.prisma.uIConfig.findUnique({ where: { id: configId } });
    if (!target) throw ApiException.notFound('NOT_FOUND', 'UI config not found');

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.uIConfig.updateMany({
        where: { platform: target.platform, isActive: true, NOT: { id: target.id } },
        data: { isActive: false },
      });
      return tx.uIConfig.update({
        where: { id: target.id },
        data: { isActive: true, updatedById: adminId, publishedAt: new Date() },
      });
    });

    return { id: updated.id, isActive: updated.isActive, ...this.buildResponse(updated) };
  }
}
