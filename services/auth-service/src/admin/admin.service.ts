import { Injectable } from '@nestjs/common';
import { Prisma } from '@ghar-ka-khana/database';
import type {
  AdminCreateUserInput,
  AdminUpdateUserInput,
  AdminSellerDecisionInput,
  UserRole,
} from '@ghar-ka-khana/shared-types';
import {
  ApiException,
  buildPaginated,
  normalizeIndianPhone,
  PrismaService,
  sendNotification,
  type Paginated,
} from '@ghar-ka-khana/service-kit';
import bcrypt from 'bcryptjs';
import { getEnvNumber } from '@ghar-ka-khana/service-kit';
import { TokenService } from '../auth/token.service';
import {
  sanitizeDeliveryProfile,
  sanitizeSellerProfile,
  type SafeDeliveryProfile,
  type SafeSellerProfile,
} from '../profile/sanitizers';

interface UserListQuery {
  role?: UserRole;
  status?: 'PENDING_VERIFICATION' | 'ACTIVE' | 'PENDING_APPROVAL' | 'SUSPENDED' | 'REJECTED' | 'DELETED';
  search?: string;
  page: number;
  limit: number;
}

interface ApprovalQueueQuery {
  approvalStatus?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';
  search?: string;
  page: number;
  limit: number;
}

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokenService,
  ) {}

  private safeUserSelect = {
    id: true,
    role: true,
    name: true,
    email: true,
    phone: true,
    avatarUrl: true,
    status: true,
    emailVerifiedAt: true,
    phoneVerifiedAt: true,
    lastLoginAt: true,
    createdAt: true,
    deletedAt: true,
    sellerProfile: { select: { id: true, approvalStatus: true, kitchenName: true, kitchenStatus: true } },
    deliveryProfile: { select: { id: true, approvalStatus: true, isOnline: true } },
  } satisfies Prisma.UserSelect;

  async listUsers(query: UserListQuery): Promise<Paginated<unknown>> {
    const where: Prisma.UserWhereInput = {};
    if (query.role) where.role = query.role;
    if (query.status) where.status = query.status;
    if (query.search) {
      where.OR = [
        { name: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
        { phone: { contains: query.search } },
      ];
    }
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: this.safeUserSelect,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.user.count({ where }),
    ]);
    return buildPaginated(items, total, query.page, query.limit);
  }

  async createUser(adminId: string, input: AdminCreateUserInput) {
    const email = input.email.toLowerCase();
    const phone = normalizeIndianPhone(input.phone);

    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ email }, { phone }] },
      select: { email: true, phone: true },
    });
    if (existing) {
      const field = existing.email === email ? 'email address' : 'mobile number';
      throw ApiException.conflict('CONFLICT', `An account with this ${field} already exists.`);
    }

    const rounds = getEnvNumber('BCRYPT_ROUNDS', 12);
    const passwordHash = await bcrypt.hash(input.password, rounds);
    const now = new Date();

    const created = await this.prisma.user.create({
      data: {
        name: input.name.trim(),
        email,
        phone,
        passwordHash,
        role: input.role,
        status: input.status,
        emailVerifiedAt: input.emailVerified ? now : null,
        phoneVerifiedAt: input.phoneVerified ? now : null,
        deletedAt: input.status === 'DELETED' ? now : null,
        ...(input.role === 'CUSTOMER' ? { customerProfile: { create: {} } } : {}),
        ...(input.role === 'DELIVERY_PARTNER' ? { deliveryProfile: { create: {} } } : {}),
      },
      select: this.safeUserSelect,
    });

    if (input.status !== 'DELETED') {
      await sendNotification(this.prisma, {
        userId: created.id,
        type: 'ACCOUNT',
        title: 'Welcome to Ghar Ka Khana',
        body: 'Your account has been created by the Ghar Ka Khana team. Sign in with the temporary password shared with you and change it from settings.',
        data: { createdBy: adminId, role: input.role },
      });
    }

    return created;
  }

  async updateUser(adminId: string, userId: string, input: AdminUpdateUserInput) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw ApiException.notFound('NOT_FOUND', 'User not found');

    const data: Prisma.UserUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.avatarUrl !== undefined) data.avatarUrl = input.avatarUrl;

    if (input.email !== undefined && input.email.toLowerCase() !== user.email) {
      const email = input.email.toLowerCase();
      const taken = await this.prisma.user.findFirst({
        where: { email, NOT: { id: userId } },
        select: { id: true },
      });
      if (taken) throw ApiException.conflict('CONFLICT', 'Email is already used by another account');
      data.email = email;
      data.emailVerifiedAt = new Date();
    }

    if (input.phone !== undefined) {
      const phone = normalizeIndianPhone(input.phone);
      if (phone !== user.phone) {
        const taken = await this.prisma.user.findFirst({
          where: { phone, NOT: { id: userId } },
          select: { id: true },
        });
        if (taken) throw ApiException.conflict('CONFLICT', 'Mobile number is already used by another account');
        data.phone = phone;
        data.phoneVerifiedAt = new Date();
      }
    }

    if (input.status !== undefined && input.status !== user.status) {
      data.status = input.status;
      data.deletedAt = input.status === 'DELETED' ? new Date() : null;
      if (input.status === 'SUSPENDED' || input.status === 'DELETED') {
        await this.tokens.revokeAllForUser(userId);
      }
    }

    if (Object.keys(data).length === 0) {
      return this.prisma.user.findUnique({ where: { id: userId }, select: this.safeUserSelect });
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data,
      select: this.safeUserSelect,
    });

    await sendNotification(this.prisma, {
      userId,
      type: 'ACCOUNT',
      title: 'Account updated by support',
      body: 'Your account details were updated by Ghar Ka Khana support.',
      data: { updatedBy: adminId },
    });

    return updated;
  }

  async resetUserPassword(adminId: string, userId: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw ApiException.notFound('NOT_FOUND', 'User not found');
    const rounds = getEnvNumber('BCRYPT_ROUNDS', 12);
    const passwordHash = await bcrypt.hash(newPassword, rounds);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash, status: user.status === 'PENDING_VERIFICATION' ? user.status : user.status },
    });
    await this.tokens.revokeAllForUser(userId);
    await sendNotification(this.prisma, {
      userId,
      type: 'ACCOUNT',
      title: 'Password reset by support',
      body: 'Support has reset your password. Sign in with the new password shared with you and change it from settings.',
      data: { updatedBy: adminId },
    });
    return { reset: true };
  }

  async listSellers(query: ApprovalQueueQuery): Promise<Paginated<SafeSellerProfile>> {
    const where: Prisma.SellerProfileWhereInput = {};
    if (query.approvalStatus) where.approvalStatus = query.approvalStatus;
    if (query.search) {
      where.OR = [
        { kitchenName: { contains: query.search, mode: 'insensitive' } },
        { ownerDisplayName: { contains: query.search, mode: 'insensitive' } },
        { areaName: { contains: query.search, mode: 'insensitive' } },
        { city: { contains: query.search, mode: 'insensitive' } },
        { user: { email: { contains: query.search, mode: 'insensitive' } } },
        { user: { phone: { contains: query.search } } },
      ];
    }
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.sellerProfile.findMany({
        where,
        include: {
          user: {
            select: { id: true, name: true, email: true, phone: true, status: true, avatarUrl: true },
          },
        },
        orderBy: [{ approvalStatus: 'asc' }, { createdAt: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.sellerProfile.count({ where }),
    ]);

    const items = rows.map((row) => {
      const { user, ...profile } = row;
      return { ...sanitizeSellerProfile(profile as never), user };
    });
    return buildPaginated(items as unknown as SafeSellerProfile[], total, query.page, query.limit);
  }

  async listDeliveries(query: ApprovalQueueQuery): Promise<Paginated<SafeDeliveryProfile>> {
    const where: Prisma.DeliveryProfileWhereInput = {};
    if (query.approvalStatus) where.approvalStatus = query.approvalStatus;
    if (query.search) {
      where.OR = [
        { vehicleNumber: { contains: query.search, mode: 'insensitive' } },
        { user: { name: { contains: query.search, mode: 'insensitive' } } },
        { user: { email: { contains: query.search, mode: 'insensitive' } } },
        { user: { phone: { contains: query.search } } },
      ];
    }
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.deliveryProfile.findMany({
        where,
        include: {
          user: {
            select: { id: true, name: true, email: true, phone: true, status: true, avatarUrl: true },
          },
        },
        orderBy: [{ approvalStatus: 'asc' }, { createdAt: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.deliveryProfile.count({ where }),
    ]);

    const items = rows.map((row) => {
      const { user, ...profile } = row;
      return { ...sanitizeDeliveryProfile(profile as never), user };
    });
    return buildPaginated(items as unknown as SafeDeliveryProfile[], total, query.page, query.limit);
  }

  async decideSeller(adminId: string, sellerId: string, input: AdminSellerDecisionInput) {
    const seller = await this.prisma.sellerProfile.findUnique({
      where: { id: sellerId },
      include: { user: { select: { id: true, name: true } } },
    });
    if (!seller) throw ApiException.notFound('NOT_FOUND', 'Seller profile not found');

    const reason = input.reason?.trim();
    if ((input.decision === 'REJECT' || input.decision === 'SUSPEND') && !reason) {
      throw ApiException.badRequest('VALIDATION_ERROR', `A reason is required to ${input.decision.toLowerCase()} a seller`);
    }

    const now = new Date();
    const profileData: Prisma.SellerProfileUpdateInput = { approvedBy: { connect: { id: adminId } } };
    let userStatus: 'ACTIVE' | 'REJECTED' | 'SUSPENDED' = 'ACTIVE';
    let notificationTitle = '';
    let notificationBody = '';

    switch (input.decision) {
      case 'APPROVE':
        profileData.approvalStatus = 'APPROVED';
        profileData.approvedAt = now;
        profileData.rejectionReason = null;
        profileData.suspensionReason = null;
        userStatus = 'ACTIVE';
        notificationTitle = 'Kitchen approved 🎉';
        notificationBody = `${seller.kitchenName} is now live on Ghar Ka Khana. Go online and start accepting orders.`;
        break;
      case 'REJECT':
        profileData.approvalStatus = 'REJECTED';
        profileData.rejectionReason = reason;
        profileData.approvedAt = null;
        userStatus = 'REJECTED';
        notificationTitle = 'Kitchen application needs changes';
        notificationBody = `Your kitchen profile was not approved: ${reason}. Update your details and resubmit.`;
        break;
      case 'SUSPEND':
        profileData.approvalStatus = 'SUSPENDED';
        profileData.suspensionReason = reason;
        profileData.kitchenStatus = 'OFFLINE';
        userStatus = 'SUSPENDED';
        notificationTitle = 'Kitchen suspended';
        notificationBody = `Your kitchen has been suspended: ${reason}. Contact support for assistance.`;
        break;
      case 'REINSTATE':
        profileData.approvalStatus = 'APPROVED';
        profileData.suspensionReason = null;
        profileData.rejectionReason = null;
        profileData.approvedAt = now;
        userStatus = 'ACTIVE';
        notificationTitle = 'Kitchen reinstated';
        notificationBody = 'Your kitchen has been reinstated. You can go online and accept orders again.';
        break;
    }

    const [updated] = await this.prisma.$transaction([
      this.prisma.sellerProfile.update({ where: { id: sellerId }, data: profileData }),
      this.prisma.user.update({ where: { id: seller.userId }, data: { status: userStatus } }),
    ]);

    await sendNotification(this.prisma, {
      userId: seller.userId,
      type: 'ACCOUNT',
      title: notificationTitle,
      body: notificationBody,
      data: { decision: input.decision, sellerId },
    });

    return sanitizeSellerProfile(updated);
  }

  async setSellerKitchenStatus(sellerId: string, kitchenStatus: 'ONLINE' | 'OFFLINE') {
    const seller = await this.prisma.sellerProfile.findUnique({
      where: { id: sellerId },
      select: { id: true, approvalStatus: true, kitchenName: true, userId: true },
    });
    if (!seller) throw ApiException.notFound('NOT_FOUND', 'Seller profile not found');
    if (kitchenStatus === 'ONLINE' && seller.approvalStatus !== 'APPROVED') {
      throw ApiException.badRequest('VALIDATION_ERROR', 'Only an approved kitchen can be switched online');
    }
    const updated = await this.prisma.sellerProfile.update({
      where: { id: sellerId },
      data: { kitchenStatus },
    });
    await sendNotification(this.prisma, {
      userId: seller.userId,
      type: 'ACCOUNT',
      title: kitchenStatus === 'ONLINE' ? 'Kitchen switched online by support' : 'Kitchen switched offline by support',
      body:
        kitchenStatus === 'ONLINE'
          ? `${seller.kitchenName} is now online and accepting orders.`
          : `${seller.kitchenName} has been switched offline by support.`,
      data: { kitchenStatus, sellerId },
    });
    return sanitizeSellerProfile(updated);
  }

  async decideDelivery(adminId: string, deliveryProfileId: string, input: AdminSellerDecisionInput) {
    const profile = await this.prisma.deliveryProfile.findUnique({
      where: { id: deliveryProfileId },
      include: { user: { select: { id: true, name: true } } },
    });
    if (!profile) throw ApiException.notFound('NOT_FOUND', 'Delivery profile not found');

    const reason = input.reason?.trim();
    if ((input.decision === 'REJECT' || input.decision === 'SUSPEND') && !reason) {
      throw ApiException.badRequest('VALIDATION_ERROR', `A reason is required to ${input.decision.toLowerCase()} a delivery partner`);
    }

    const now = new Date();
    const profileData: Prisma.DeliveryProfileUpdateInput = { approvedBy: { connect: { id: adminId } } };
    let userStatus: 'ACTIVE' | 'REJECTED' | 'SUSPENDED' = 'ACTIVE';
    let notificationTitle = '';
    let notificationBody = '';

    switch (input.decision) {
      case 'APPROVE':
        profileData.approvalStatus = 'APPROVED';
        profileData.approvedAt = now;
        profileData.rejectionReason = null;
        profileData.suspensionReason = null;
        userStatus = 'ACTIVE';
        notificationTitle = 'Delivery partner approved 🎉';
        notificationBody = 'You are approved to deliver orders on Ghar Ka Khana. Go online to start receiving deliveries.';
        break;
      case 'REJECT':
        profileData.approvalStatus = 'REJECTED';
        profileData.rejectionReason = reason;
        profileData.approvedAt = null;
        userStatus = 'REJECTED';
        notificationTitle = 'Delivery partner application needs changes';
        notificationBody = `Your application was not approved: ${reason}. Update your details and resubmit.`;
        break;
      case 'SUSPEND':
        profileData.approvalStatus = 'SUSPENDED';
        profileData.suspensionReason = reason;
        profileData.isOnline = false;
        userStatus = 'SUSPENDED';
        notificationTitle = 'Delivery account suspended';
        notificationBody = `Your delivery account has been suspended: ${reason}. Contact support for assistance.`;
        break;
      case 'REINSTATE':
        profileData.approvalStatus = 'APPROVED';
        profileData.suspensionReason = null;
        profileData.rejectionReason = null;
        profileData.approvedAt = now;
        userStatus = 'ACTIVE';
        notificationTitle = 'Delivery account reinstated';
        notificationBody = 'Your delivery account has been reinstated. Go online to start receiving deliveries.';
        break;
    }

    const [updated] = await this.prisma.$transaction([
      this.prisma.deliveryProfile.update({ where: { id: deliveryProfileId }, data: profileData }),
      this.prisma.user.update({ where: { id: profile.userId }, data: { status: userStatus } }),
    ]);

    await sendNotification(this.prisma, {
      userId: profile.userId,
      type: 'ACCOUNT',
      title: notificationTitle,
      body: notificationBody,
      data: { decision: input.decision, deliveryProfileId },
    });

    return sanitizeDeliveryProfile(updated);
  }

  async setDeliveryOnlineStatus(deliveryProfileId: string, isOnline: boolean) {
    const profile = await this.prisma.deliveryProfile.findUnique({
      where: { id: deliveryProfileId },
      select: { id: true, approvalStatus: true, userId: true },
    });
    if (!profile) throw ApiException.notFound('NOT_FOUND', 'Delivery profile not found');
    if (isOnline && profile.approvalStatus !== 'APPROVED') {
      throw ApiException.badRequest('VALIDATION_ERROR', 'Only an approved delivery partner can be switched online');
    }
    const updated = await this.prisma.deliveryProfile.update({
      where: { id: deliveryProfileId },
      data: { isOnline, lastLocationAt: new Date() },
    });
    await sendNotification(this.prisma, {
      userId: profile.userId,
      type: 'ACCOUNT',
      title: isOnline ? 'Delivery status set online by support' : 'Delivery status set offline by support',
      body: isOnline
        ? 'Support has marked you online. Refresh the app to see available deliveries.'
        : 'Support has marked you offline. Contact support if this was unexpected.',
      data: { isOnline, deliveryProfileId },
    });
    return sanitizeDeliveryProfile(updated);
  }
}
