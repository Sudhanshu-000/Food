import { Injectable } from '@nestjs/common';
import type {
  UpsertCustomerProfileInput,
  UpsertDeliveryProfileInput,
  UpsertSellerProfileInput,
  UserRole,
} from '@ghar-ka-khana/shared-types';
import {
  ApiException,
  assertLivePhotoFresh,
  encryptSecret,
  PrismaService,
} from '@ghar-ka-khana/service-kit';
import type { DeliveryProfile, SellerProfile } from '@ghar-ka-khana/database';
import { sanitizeDeliveryProfile, sanitizeSellerProfile } from './sanitizers';

@Injectable()
export class ProfileService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertVerifiedSubmitter(userId: string, expectedRole: UserRole): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw ApiException.notFound('NOT_FOUND', 'User not found');
    if (user.role !== expectedRole) {
      throw ApiException.forbidden('FORBIDDEN', `Only ${expectedRole} accounts can submit this profile`);
    }
    if (user.deletedAt || user.status === 'DELETED') {
      throw ApiException.unauthorized('UNAUTHORIZED', 'Invalid account');
    }
    if (user.status === 'SUSPENDED') {
      throw ApiException.forbidden(
        'ACCOUNT_SUSPENDED',
        'Your account is suspended. Contact support to resolve this.',
      );
    }
    if (!user.phoneVerifiedAt || !user.emailVerifiedAt) {
      throw ApiException.forbidden(
        !user.phoneVerifiedAt ? 'PHONE_NOT_VERIFIED' : 'EMAIL_NOT_VERIFIED',
        'Verify both your mobile number and email before submitting KYC details',
      );
    }
  }

  /** Customer onboarding profile step, shown immediately after T&C acceptance. */
  async upsertCustomerProfile(userId: string, input: UpsertCustomerProfileInput) {
    await this.assertVerifiedSubmitter(userId, 'CUSTOMER');

    let dateOfBirth: Date | null | undefined;
    if (input.dateOfBirth) {
      const parsed = new Date(`${input.dateOfBirth}T00:00:00.000Z`);
      if (Number.isNaN(parsed.getTime())) {
        throw ApiException.badRequest('VALIDATION_ERROR', 'Enter a valid date of birth');
      }
      const now = new Date();
      const age = (now.getTime() - parsed.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
      if (parsed.getTime() > now.getTime() || age > 120) {
        throw ApiException.badRequest('VALIDATION_ERROR', 'Enter a valid date of birth');
      }
      dateOfBirth = parsed;
    }

    const profileData = {
      dietaryPreference: input.dietaryPreference,
      ...(input.gender !== undefined ? { gender: input.gender } : {}),
      ...(dateOfBirth !== undefined ? { dateOfBirth } : {}),
      preferredLanguage: input.preferredLanguage,
      ...(input.profilePhotoUrl !== undefined ? { profilePhotoUrl: input.profilePhotoUrl } : {}),
      profileCompletedAt: new Date(),
    };

    const saved = await this.prisma.$transaction(async (tx) => {
      if (input.name) {
        await tx.user.update({ where: { id: userId }, data: { name: input.name } });
      }
      return tx.customerProfile.upsert({
        where: { userId },
        create: { userId, ...profileData },
        update: profileData,
      });
    });

    return {
      profile: {
        ...saved,
        profileCompletedAt: saved.profileCompletedAt?.toISOString() ?? null,
      },
      completed: true,
    };
  }

  async upsertSellerProfile(
    userId: string,
    input: UpsertSellerProfileInput,
  ): Promise<ReturnType<typeof sanitizeSellerProfile>> {
    await this.assertVerifiedSubmitter(userId, 'SELLER');

    assertLivePhotoFresh(input.kitchenPhoto, 'kitchenPhoto');
    if (input.profilePhoto) assertLivePhotoFresh(input.profilePhoto, 'profilePhoto');
    if (input.govtIdPhoto) assertLivePhotoFresh(input.govtIdPhoto, 'govtIdPhoto');
    if (input.fssaiPhoto) assertLivePhotoFresh(input.fssaiPhoto, 'fssaiPhoto');

    const data = {
      kitchenName: input.kitchenName,
      ownerDisplayName: input.ownerDisplayName,
      bio: input.bio ?? null,
      kitchenPhotoUrl: input.kitchenPhoto.url,
      kitchenPhotoCapturedAt: input.kitchenPhoto.capturedAt,
      profilePhotoUrl: input.profilePhoto?.url ?? null,
      govtIdType: input.govtIdType ?? null,
      govtIdNumberEncrypted: input.govtIdNumber ? encryptSecret(input.govtIdNumber) : null,
      govtIdPhotoUrl: input.govtIdPhoto?.url ?? null,
      fssaiNumber: input.fssaiNumber ?? null,
      fssaiPhotoUrl: input.fssaiPhoto?.url ?? null,
      approvalStatus: 'PENDING' as const,
      rejectionReason: null,
      suspensionReason: null,
      approvedAt: null,
      approvedById: null,
      kitchenStatus: 'OFFLINE' as const,
      opensAt: input.opensAt ?? null,
      closesAt: input.closesAt ?? null,
      prepTimeMinutes: input.prepTimeMinutes,
      dailyOrderLimit: input.dailyOrderLimit ?? null,
      addressLine1: input.addressLine1,
      addressLine2: input.addressLine2 ?? null,
      landmark: input.landmark ?? null,
      areaName: input.areaName,
      city: input.city,
      state: input.state,
      pincode: input.pincode,
      latitude: input.latitude,
      longitude: input.longitude,
    };

    const saved: SellerProfile = await this.prisma.$transaction(async (tx) => {
      const profile = await tx.sellerProfile.upsert({
        where: { userId },
        create: { userId, ...data },
        update: data,
      });
      await tx.user.update({ where: { id: userId }, data: { status: 'PENDING_APPROVAL' } });
      return profile;
    });

    return sanitizeSellerProfile(saved);
  }

  async upsertDeliveryProfile(
    userId: string,
    input: UpsertDeliveryProfileInput,
  ): Promise<ReturnType<typeof sanitizeDeliveryProfile>> {
    await this.assertVerifiedSubmitter(userId, 'DELIVERY_PARTNER');

    assertLivePhotoFresh(input.profilePhoto, 'profilePhoto');
    assertLivePhotoFresh(input.licensePhoto, 'licensePhoto');
    if (input.govtIdPhoto) assertLivePhotoFresh(input.govtIdPhoto, 'govtIdPhoto');

    const data = {
      profilePhotoUrl: input.profilePhoto.url,
      vehicleType: input.vehicleType,
      vehicleNumber: input.vehicleNumber ?? null,
      licenseNumberEncrypted: encryptSecret(input.licenseNumber),
      licensePhotoUrl: input.licensePhoto.url,
      govtIdNumberEncrypted: input.govtIdNumber ? encryptSecret(input.govtIdNumber) : null,
      govtIdPhotoUrl: input.govtIdPhoto?.url ?? null,
      upiIdEncrypted: input.upiId ? encryptSecret(input.upiId) : null,
      bankAccountEncrypted: input.bankAccountNumber ? encryptSecret(input.bankAccountNumber) : null,
      bankIfscEncrypted: input.bankIfsc ? encryptSecret(input.bankIfsc) : null,
      approvalStatus: 'PENDING' as const,
      rejectionReason: null,
      suspensionReason: null,
      approvedAt: null,
      approvedById: null,
      isOnline: false,
    };

    const saved: DeliveryProfile = await this.prisma.$transaction(async (tx) => {
      const profile = await tx.deliveryProfile.upsert({
        where: { userId },
        create: { userId, ...data },
        update: data,
      });
      await tx.user.update({ where: { id: userId }, data: { status: 'PENDING_APPROVAL' } });
      return profile;
    });

    return sanitizeDeliveryProfile(saved);
  }
}
