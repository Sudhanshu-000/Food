import { Injectable } from '@nestjs/common';
import { Prisma } from '@ghar-ka-khana/database';
import { PLATFORM_SETTING_KEYS } from '@ghar-ka-khana/database';
import { ApiException, loadCodPolicy, loadPricingConfig, PrismaService } from '@ghar-ka-khana/service-kit';

type SettingKey = (typeof PLATFORM_SETTING_KEYS)[keyof typeof PLATFORM_SETTING_KEYS];

const ALLOWED_KEYS = new Set<string>(Object.values(PLATFORM_SETTING_KEYS));

const KEY_VALIDATORS: Record<string, (value: unknown) => string | null> = {
  [PLATFORM_SETTING_KEYS.COMMISSION_PERCENT]: (value) => {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 && n <= 100 ? null : 'commission.percent must be a number between 0 and 100';
  },
  [PLATFORM_SETTING_KEYS.COD_ENABLED]: (value) =>
    typeof value === 'boolean' ? null : 'cod.enabled must be a boolean',
  [PLATFORM_SETTING_KEYS.COD_DISABLED_PINCODES]: (value) =>
    Array.isArray(value) && value.every((p) => /^\d{6}$/.test(String(p)))
      ? null
      : 'cod.disabledPincodes must be an array of 6-digit pincodes',
  [PLATFORM_SETTING_KEYS.RIDER_BASE_FEE]: (value) => {
    const n = Number(value);
    return Number.isFinite(n) && n >= 0 ? null : 'rider.perOrderBaseFee must be a non-negative number';
  },
  [PLATFORM_SETTING_KEYS.SELLER_RESPONSE_TIMEOUT_SECONDS]: (value) => {
    const n = Number(value);
    return Number.isInteger(n) && n >= 30 && n <= 3600
      ? null
      : 'order.sellerResponseTimeoutSeconds must be an integer between 30 and 3600';
  },
  [PLATFORM_SETTING_KEYS.SUPPORT_PHONE]: (value) =>
    /^\d{10}$/.test(String(value)) ? null : 'support.phone must be a 10-digit mobile number',
  [PLATFORM_SETTING_KEYS.DELIVERY_FEE_SLABS]: (value) =>
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((slab) => {
      if (!slab || typeof slab !== 'object') return false;
      const s = slab as { upToKm?: unknown; fee?: unknown };
      const km = Number(s.upToKm);
      const fee = Number(s.fee);
      return Number.isFinite(km) && km > 0 && Number.isFinite(fee) && fee >= 0;
    })
      ? null
      : 'delivery.fee.slabs must be a non-empty array of { upToKm, fee }',
};

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const [rows, pricing, cod] = await Promise.all([
      this.prisma.platformSetting.findMany({ orderBy: { key: 'asc' } }),
      loadPricingConfig(this.prisma),
      loadCodPolicy(this.prisma),
    ]);
    return { settings: rows, effectivePricing: pricing, effectiveCod: cod };
  }

  async put(adminId: string, key: string, input: { value?: unknown; description?: string }) {
    if (input.value === undefined) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'value is required');
    }
    if (!ALLOWED_KEYS.has(key)) {
      throw ApiException.badRequest('VALIDATION_ERROR', `Unknown setting key: ${key}`);
    }
    const validator = KEY_VALIDATORS[key];
    if (validator) {
      const problem = validator(input.value);
      if (problem) throw ApiException.badRequest('VALIDATION_ERROR', problem);
    }

    let value: Prisma.InputJsonValue;
    const numericKeys: SettingKey[] = [
      PLATFORM_SETTING_KEYS.COMMISSION_PERCENT,
      PLATFORM_SETTING_KEYS.RIDER_BASE_FEE,
      PLATFORM_SETTING_KEYS.SELLER_RESPONSE_TIMEOUT_SECONDS,
    ];
    if (numericKeys.includes(key as SettingKey)) {
      value = Number(input.value);
    } else if (key === PLATFORM_SETTING_KEYS.SUPPORT_PHONE) {
      value = String(input.value);
    } else {
      value = input.value as Prisma.InputJsonValue;
    }

    const existing = await this.prisma.platformSetting.findUnique({ where: { key } });
    const setting = existing
      ? await this.prisma.platformSetting.update({
          where: { key },
          data: {
            value,
            ...(input.description !== undefined ? { description: input.description } : {}),
            updatedById: adminId,
          },
        })
      : await this.prisma.platformSetting.create({
          data: {
            key,
            value,
            description: input.description ?? null,
            updatedById: adminId,
          },
        });
    return setting;
  }

  codEligibility(pincode: string) {
    return loadCodPolicy(this.prisma).then((policy) => ({
      pincode,
      codAllowed: policy.codEnabled && !policy.disabledPincodes.includes(pincode),
      codEnabled: policy.codEnabled,
    }));
  }
}

