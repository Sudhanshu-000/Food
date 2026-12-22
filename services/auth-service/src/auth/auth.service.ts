import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@ghar-ka-khana/database';
import type {
  AuthSessionPayload,
  AuthenticatedUser,
  AuthSessionResponse,
  ChangePasswordInput,
  ForgotPasswordInput,
  ForgotPasswordResponse,
  GoogleOAuthInput,
  LoginInput,
  OtpChannel,
  OtpDispatchResult,
  OtpPurpose,
  RefreshTokenInput,
  RegisterInput,
  RegisterResponse,
  ResetPasswordInput,
  SendOtpInput,
  VerifyOtpInput,
  VerifyPhoneFirebaseInput,
} from '@ghar-ka-khana/shared-types';
import {
  ApiException,
  buildPaginated,
  GatewayUser,
  getEnvBool,
  getEnvNumber,
  IS_PRODUCTION,
  maskEmail,
  maskPhone,
  normalizeIndianPhone,
  PrismaService,
  sendNotification,
  type Paginated,
} from '@ghar-ka-khana/service-kit';
import bcrypt from 'bcryptjs';
import { FirebaseTokenVerifier } from './firebase-token.verifier';
import { GoogleTokenVerifier } from './google-token.verifier';
import { MailService } from './mail.service';
import { normalizeOtpIdentifier, OtpService } from './otp.service';
import { SmsService } from './sms.service';
import { TokenService, type SessionMeta } from './token.service';
import { LegalService } from '../legal/legal.service';
import { sanitizeDeliveryProfile, sanitizeSellerProfile } from '../profile/sanitizers';

const USER_APPROVAL_INCLUDE = {
  sellerProfile: { select: { approvalStatus: true } },
  deliveryProfile: { select: { approvalStatus: true, profilePhotoUrl: true } },
} satisfies Prisma.UserInclude;

type UserWithApprovals = Prisma.UserGetPayload<{ include: typeof USER_APPROVAL_INCLUDE }>;

type LogoutInput = { refreshToken?: string; allDevices?: boolean };

function isFirebasePhoneMode(): boolean {
  return getEnvBool('FIREBASE_CLIENT_SIDE_PHONE_AUTH', true);
}

function exposeDevOtpAllowed(): boolean {
  return !IS_PRODUCTION() && getEnvBool('OTP_DEV_MODE', true);
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly otp: OtpService,
    private readonly mail: MailService,
    private readonly sms: SmsService,
    private readonly tokens: TokenService,
    private readonly google: GoogleTokenVerifier,
    private readonly firebase: FirebaseTokenVerifier,
    private readonly legal: LegalService,
  ) {}

  // ── Helpers ────────────────────────────────────────────────────────────────

  private async loadUser(userId: string): Promise<UserWithApprovals | null> {
    return this.prisma.user.findUnique({
      where: { id: userId },
      include: USER_APPROVAL_INCLUDE,
    });
  }

  private toAuthUser(user: UserWithApprovals): AuthenticatedUser {
    return {
      id: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      emailVerified: user.emailVerifiedAt !== null,
      phoneVerified: user.phoneVerifiedAt !== null,
      status: user.status,
      sellerApprovalStatus: user.sellerProfile?.approvalStatus ?? null,
      deliveryApprovalStatus: user.deliveryProfile?.approvalStatus ?? null,
    };
  }

  private async nextStepFor(
    user: UserWithApprovals,
  ): Promise<NonNullable<AuthSessionResponse['nextStep']>> {
    if (!user.phoneVerifiedAt) return 'VERIFY_MOBILE';
    if (!user.emailVerifiedAt) return 'VERIFY_EMAIL';

    // After dual verification every role must accept the currently published
    // Terms & Conditions for its audience before moving to profile / dashboard.
    const termsAccepted = await this.legal.hasAcceptedActive(user.id, user.role);
    if (!termsAccepted) return 'ACCEPT_TERMS';

    if (user.role === 'CUSTOMER') {
      const customerProfile = await this.prisma.customerProfile.findUnique({
        where: { userId: user.id },
        select: { profileCompletedAt: true },
      });
      return customerProfile?.profileCompletedAt ? 'DONE' : 'COMPLETE_CUSTOMER_PROFILE';
    }

    if (user.role === 'SELLER') {
      if (!user.sellerProfile) return 'COMPLETE_SELLER_PROFILE';
      if (user.sellerProfile.approvalStatus === 'APPROVED') return 'DONE';
      if (user.sellerProfile.approvalStatus === 'REJECTED') return 'COMPLETE_SELLER_PROFILE';
      return 'WAIT_FOR_ADMIN_APPROVAL';
    }

    if (user.role === 'DELIVERY_PARTNER') {
      if (!user.deliveryProfile || !user.deliveryProfile.profilePhotoUrl) {
        return 'COMPLETE_DELIVERY_PROFILE';
      }
      if (user.deliveryProfile.approvalStatus === 'APPROVED') return 'DONE';
      if (user.deliveryProfile.approvalStatus === 'REJECTED') return 'COMPLETE_DELIVERY_PROFILE';
      return 'WAIT_FOR_ADMIN_APPROVAL';
    }

    return 'DONE';
  }

  /** Derives User.status from verification + approval state (never overrides admin SUSPENDED/DELETED). */
  private async syncStatus(user: UserWithApprovals): Promise<UserWithApprovals> {
    if (!user.emailVerifiedAt || !user.phoneVerifiedAt) return user;
    if (['SUSPENDED', 'DELETED'].includes(user.status)) return user;

    let desired: UserWithApprovals['status'] = 'ACTIVE';
    if (user.role === 'SELLER') {
      desired = user.sellerProfile?.approvalStatus === 'APPROVED' ? 'ACTIVE' : 'PENDING_APPROVAL';
    } else if (user.role === 'DELIVERY_PARTNER') {
      desired = user.deliveryProfile?.approvalStatus === 'APPROVED' ? 'ACTIVE' : 'PENDING_APPROVAL';
    }

    if (user.status === desired) return user;
    await this.prisma.user.update({ where: { id: user.id }, data: { status: desired } });
    return { ...user, status: desired };
  }

  private async issueSessionPayload(
    user: UserWithApprovals,
    meta: SessionMeta,
  ): Promise<AuthSessionPayload> {
    const session = await this.tokens.createSession({ id: user.id, role: user.role }, meta);
    return {
      user: this.toAuthUser(user),
      tokens: session.tokens,
      refreshToken: session.refreshToken,
      nextStep: await this.nextStepFor(user),
    };
  }

  private async dispatchOtp(
    channel: OtpChannel,
    identifier: string,
    purpose: OtpPurpose,
  ): Promise<OtpDispatchResult> {
    const masked = channel === 'EMAIL' ? maskEmail(identifier) : maskPhone(identifier);

    if (channel === 'MOBILE' && isFirebasePhoneMode()) {
      return {
        channel,
        identifierMasked: masked,
        sent: false,
        requiresFirebase: true,
        message:
          'Verify this mobile number with Firebase Phone Auth, then POST the ID token to /auth/verify-phone/firebase',
      };
    }

    const issued = await this.otp.issue(purpose, channel, identifier);
    let delivered = false;
    if (channel === 'EMAIL') {
      const result = await this.mail.sendOtp(identifier, issued.otp, purpose, issued.ttlSeconds);
      delivered = result.delivered;
    } else {
      const result = await this.sms.sendOtp(identifier, issued.otp, purpose, issued.ttlSeconds);
      delivered = result.delivered;
    }

    const devOtp = exposeDevOtpAllowed() && !delivered ? issued.otp : undefined;
    return {
      channel,
      identifierMasked: masked,
      sent: true,
      delivered,
      ttlSeconds: issued.ttlSeconds,
      resendAfterSeconds: issued.resendAfterSeconds,
      ...(devOtp ? { devOtp } : {}),
    };
  }

  private async safeDispatchOtp(
    channel: OtpChannel,
    identifier: string,
    purpose: OtpPurpose,
  ): Promise<OtpDispatchResult> {
    try {
      return await this.dispatchOtp(channel, identifier, purpose);
    } catch (error) {
      if (error instanceof ApiException && error.getStatus() === 429) throw error;
      this.logger.error(`OTP dispatch failed (${channel}): ${(error as Error).message}`);
      const masked = channel === 'EMAIL' ? maskEmail(identifier) : maskPhone(identifier);
      return {
        channel,
        identifierMasked: masked,
        sent: false,
        delivered: false,
        message: 'OTP could not be sent right now. Please retry from "Resend OTP".',
      };
    }
  }

  private async assertLoginAllowed(user: UserWithApprovals): Promise<void> {
    if (user.deletedAt || user.status === 'DELETED') {
      throw ApiException.unauthorized('UNAUTHORIZED', 'Invalid credentials');
    }
    if (user.status === 'SUSPENDED') {
      throw ApiException.forbidden(
        'ACCOUNT_SUSPENDED',
        'Your account has been suspended. Contact support for help.',
      );
    }
    if (!user.phoneVerifiedAt || !user.emailVerifiedAt) {
      const code = !user.phoneVerifiedAt ? 'PHONE_NOT_VERIFIED' : 'EMAIL_NOT_VERIFIED';
      throw ApiException.forbidden(
        code,
        'Verify your mobile number and email to continue',
        {
          nextStep: await this.nextStepFor(user),
          phoneVerified: user.phoneVerifiedAt !== null,
          emailVerified: user.emailVerifiedAt !== null,
        },
      );
    }
  }

  // ── Registration & OTP verification ───────────────────────────────────────

  async register(input: RegisterInput, meta: SessionMeta): Promise<RegisterResponse> {
    const email = input.email.toLowerCase();
    const phone = normalizeIndianPhone(input.phone);

    const existing = await this.prisma.user.findFirst({
      where: { OR: [{ email }, { phone }] },
      select: { email: true, phone: true },
    });
    if (existing) {
      const field = existing.email === email ? 'email' : 'mobile number';
      throw ApiException.conflict(
        'CONFLICT',
        `An account with this ${field} already exists. Sign in or reset your password.`,
      );
    }

    const rounds = getEnvNumber('BCRYPT_ROUNDS', 12);
    const passwordHash = await bcrypt.hash(input.password, rounds);

    const created = await this.prisma.user.create({
      data: {
        name: input.name,
        email,
        phone,
        passwordHash,
        role: input.role,
        status: 'PENDING_VERIFICATION',
        ...(input.role === 'CUSTOMER' ? { customerProfile: { create: {} } } : {}),
        ...(input.role === 'DELIVERY_PARTNER' ? { deliveryProfile: { create: {} } } : {}),
      },
      include: USER_APPROVAL_INCLUDE,
    });

    const [emailDispatch, mobileDispatch] = await Promise.all([
      this.safeDispatchOtp('EMAIL', email, 'REGISTRATION'),
      this.safeDispatchOtp('MOBILE', phone, 'REGISTRATION'),
    ]);

    const payload = await this.issueSessionPayload(created, meta);
    return { ...payload, verification: { email: emailDispatch, mobile: mobileDispatch } };
  }

  async sendOtp(input: SendOtpInput): Promise<OtpDispatchResult> {
    const identifier = normalizeOtpIdentifier(input.channel, input.identifier);
    const where: Prisma.UserWhereInput =
      input.channel === 'EMAIL' ? { email: identifier } : { phone: identifier };
    const user = await this.prisma.user.findFirst({ where, include: USER_APPROVAL_INCLUDE });

    if (input.purpose === 'RESET_PASSWORD') {
      const masked = input.channel === 'EMAIL' ? maskEmail(identifier) : maskPhone(identifier);
      if (!user || user.status === 'DELETED') {
        return {
          channel: input.channel,
          identifierMasked: masked,
          sent: true,
          delivered: true,
          message: 'If an account exists for this contact, an OTP has been sent.',
        };
      }
      if (user.status === 'SUSPENDED') {
        throw ApiException.forbidden('ACCOUNT_SUSPENDED', 'Your account is suspended. Contact support.');
      }
      return this.safeDispatchOtp(input.channel, identifier, 'RESET_PASSWORD');
    }

    if (!user) {
      throw ApiException.notFound('NOT_FOUND', 'No account found with this email or mobile number');
    }
    if (user.status === 'SUSPENDED') {
      throw ApiException.forbidden('ACCOUNT_SUSPENDED', 'Your account is suspended. Contact support.');
    }
    if (user.status === 'DELETED') {
      throw ApiException.notFound('NOT_FOUND', 'No account found with this email or mobile number');
    }
    return this.safeDispatchOtp(input.channel, identifier, input.purpose);
  }

  async verifyOtp(
    input: VerifyOtpInput,
    meta: SessionMeta,
  ): Promise<AuthSessionPayload | { verified: true }> {
    if (input.purpose === 'RESET_PASSWORD') {
      throw ApiException.badRequest(
        'VALIDATION_ERROR',
        'Use POST /auth/reset-password with the OTP to reset your password',
      );
    }

    const identifier = normalizeOtpIdentifier(input.channel, input.identifier);
    const where: Prisma.UserWhereInput =
      input.channel === 'EMAIL' ? { email: identifier } : { phone: identifier };
    const found = await this.prisma.user.findFirst({ where, include: USER_APPROVAL_INCLUDE });
    if (!found) {
      throw ApiException.notFound('NOT_FOUND', 'No account found for this identifier');
    }
    if (found.status === 'SUSPENDED') {
      throw ApiException.forbidden('ACCOUNT_SUSPENDED', 'Your account is suspended. Contact support.');
    }
    if (found.status === 'DELETED') {
      throw ApiException.unauthorized('UNAUTHORIZED', 'Invalid account');
    }

    await this.otp.verify(input.purpose, input.channel, identifier, input.otp);

    const now = new Date();
    const data: Prisma.UserUpdateInput =
      input.channel === 'EMAIL'
        ? { emailVerifiedAt: found.emailVerifiedAt ?? now }
        : { phoneVerifiedAt: found.phoneVerifiedAt ?? now };

    const updated = await this.prisma.user.update({
      where: { id: found.id },
      data,
      include: USER_APPROVAL_INCLUDE,
    });
    const synced = await this.syncStatus(updated);
    return this.issueSessionPayload(synced, meta);
  }

  async verifyPhoneWithFirebase(
    userId: string,
    input: VerifyPhoneFirebaseInput,
    meta: SessionMeta,
  ): Promise<AuthSessionPayload> {
    const user = await this.loadUser(userId);
    if (!user) throw ApiException.notFound('NOT_FOUND', 'User not found');
    if (user.status === 'SUSPENDED') {
      throw ApiException.forbidden('ACCOUNT_SUSPENDED', 'Your account is suspended. Contact support.');
    }
    if (user.deletedAt || user.status === 'DELETED') {
      throw ApiException.unauthorized('UNAUTHORIZED', 'Invalid account');
    }

    const identity = await this.firebase.verify(input.idToken);

    const phoneOwner = await this.prisma.user.findFirst({
      where: { phone: identity.phone, NOT: { id: userId } },
      select: { id: true },
    });
    if (phoneOwner) {
      throw ApiException.conflict(
        'CONFLICT',
        'This mobile number is already linked to another account. Sign in with that number instead.',
      );
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        phone: identity.phone,
        phoneVerifiedAt: user.phoneVerifiedAt ?? new Date(),
      },
      include: USER_APPROVAL_INCLUDE,
    });
    const synced = await this.syncStatus(updated);
    await this.otp.clear('REGISTRATION', 'MOBILE', identity.phone).catch(() => undefined);
    return this.issueSessionPayload(synced, meta);
  }

  // ── Password & Google auth ────────────────────────────────────────────────

  async login(input: LoginInput, meta: SessionMeta): Promise<AuthSessionPayload> {
    const rawIdentifier = input.identifier.trim();
    let user: UserWithApprovals | null;

    if (rawIdentifier.includes('@')) {
      user = await this.prisma.user.findFirst({
        where: { email: rawIdentifier.toLowerCase() },
        include: USER_APPROVAL_INCLUDE,
      });
    } else {
      let phone: string;
      try {
        phone = normalizeIndianPhone(rawIdentifier);
      } catch {
        throw ApiException.unauthorized('UNAUTHORIZED', 'Invalid email/mobile or password');
      }
      user = await this.prisma.user.findFirst({
        where: { phone },
        include: USER_APPROVAL_INCLUDE,
      });
    }

    if (!user || !user.passwordHash) {
      throw ApiException.unauthorized('UNAUTHORIZED', 'Invalid email/mobile or password');
    }

    const passwordValid = await bcrypt.compare(input.password, user.passwordHash);
    if (!passwordValid) {
      throw ApiException.unauthorized('UNAUTHORIZED', 'Invalid email/mobile or password');
    }

    await this.assertLoginAllowed(user);

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const synced = await this.syncStatus(user);
    return this.issueSessionPayload(synced, meta);
  }

  async googleOAuth(input: GoogleOAuthInput, meta: SessionMeta): Promise<AuthSessionPayload> {
    const identity = await this.google.verifyIdToken(input.idToken);

    let user = await this.prisma.user.findFirst({
      where: { OR: [{ googleId: identity.googleId }, { email: identity.email }] },
      include: USER_APPROVAL_INCLUDE,
    });

    if (user) {
      if (user.deletedAt || user.status === 'DELETED') {
        throw ApiException.unauthorized('UNAUTHORIZED', 'Invalid account');
      }
      if (user.status === 'SUSPENDED') {
        throw ApiException.forbidden('ACCOUNT_SUSPENDED', 'Your account is suspended. Contact support.');
      }
      if (!user.emailVerifiedAt && identity.emailVerified) {
        user = await this.prisma.user.update({
          where: { id: user.id },
          data: { emailVerifiedAt: new Date() },
          include: USER_APPROVAL_INCLUDE,
        });
      }
      const patch: Prisma.UserUpdateInput = {};
      if (!user.googleId) patch.googleId = identity.googleId;
      if (!user.avatarUrl && identity.picture) patch.avatarUrl = identity.picture;
      if (!user.name && identity.name) patch.name = identity.name;
      if (Object.keys(patch).length > 0) {
        user = await this.prisma.user.update({
          where: { id: user.id },
          data: patch,
          include: USER_APPROVAL_INCLUDE,
        });
      }
    } else {
      const linkedEmail = await this.prisma.user.findUnique({
        where: { email: identity.email },
        select: { id: true, role: true },
      });
      if (linkedEmail) {
        throw ApiException.conflict(
          'CONFLICT',
          'An account with this email already exists. Sign in with your password and link Google from settings.',
        );
      }
      user = await this.prisma.user.create({
        data: {
          name: identity.name ?? identity.email.split('@')[0],
          email: identity.email,
          emailVerifiedAt: identity.emailVerified ? new Date() : null,
          googleId: identity.googleId,
          avatarUrl: identity.picture,
          role: input.role,
          status: 'PENDING_VERIFICATION',
          ...(input.role === 'CUSTOMER' ? { customerProfile: { create: {} } } : {}),
          ...(input.role === 'DELIVERY_PARTNER' ? { deliveryProfile: { create: {} } } : {}),
        },
        include: USER_APPROVAL_INCLUDE,
      });
    }

    const synced = await this.syncStatus(user);
    return this.issueSessionPayload(synced, meta);
  }

  async refresh(
    input: RefreshTokenInput,
    cookieRefreshToken: string | undefined,
    meta: SessionMeta,
  ): Promise<AuthSessionPayload> {
    const token = input.refreshToken ?? cookieRefreshToken;
    if (!token) {
      throw ApiException.unauthorized('UNAUTHORIZED', 'Refresh token is required');
    }
    const rotated = await this.tokens.rotate(token, meta);
    const user = await this.loadUser(rotated.userId);
    if (!user) {
      throw ApiException.unauthorized('UNAUTHORIZED', 'Account no longer exists');
    }
    const synced = await this.syncStatus(user);
    return {
      user: this.toAuthUser(synced),
      tokens: rotated.session.tokens,
      refreshToken: rotated.session.refreshToken,
      nextStep: await this.nextStepFor(synced),
    };
  }

  async logout(
    user: GatewayUser,
    input: LogoutInput,
    cookieRefreshToken: string | undefined,
  ): Promise<{ loggedOut: true }> {
    if (input.allDevices) {
      await this.tokens.revokeAllForUser(user.id);
    } else if (input.refreshToken ?? cookieRefreshToken) {
      await this.tokens.revokeByRefreshToken((input.refreshToken ?? cookieRefreshToken) as string);
      if (user.sessionId) await this.tokens.revokeSession(user.sessionId);
    } else if (user.sessionId) {
      await this.tokens.revokeSession(user.sessionId);
    }
    return { loggedOut: true };
  }

  async forgotPassword(input: ForgotPasswordInput): Promise<ForgotPasswordResponse> {
    const identifier = normalizeOtpIdentifier(input.channel, input.identifier);
    const where: Prisma.UserWhereInput =
      input.channel === 'EMAIL' ? { email: identifier } : { phone: identifier };
    const user = await this.prisma.user.findFirst({ where, include: USER_APPROVAL_INCLUDE });
    const masked = input.channel === 'EMAIL' ? maskEmail(identifier) : maskPhone(identifier);

    if (!user || user.status === 'DELETED') {
      return {
        sent: true,
        channel: input.channel,
        identifierMasked: masked,
        message: 'If an account exists for this contact, a reset OTP has been sent.',
      };
    }
    if (user.status === 'SUSPENDED') {
      throw ApiException.forbidden('ACCOUNT_SUSPENDED', 'Your account is suspended. Contact support.');
    }

    const dispatch = await this.safeDispatchOtp(input.channel, identifier, 'RESET_PASSWORD');
    return {
      sent: dispatch.sent,
      channel: dispatch.channel,
      identifierMasked: dispatch.identifierMasked,
      message:
        dispatch.message ??
        'If an account exists for this contact, a reset OTP has been sent. Enter it with your new password.',
      ...(dispatch.requiresFirebase !== undefined ? { requiresFirebase: dispatch.requiresFirebase } : {}),
      ...(dispatch.ttlSeconds !== undefined ? { ttlSeconds: dispatch.ttlSeconds } : {}),
      ...(dispatch.resendAfterSeconds !== undefined
        ? { resendAfterSeconds: dispatch.resendAfterSeconds }
        : {}),
      ...(dispatch.devOtp ? { devOtp: dispatch.devOtp } : {}),
    };
  }

  async resetPassword(input: ResetPasswordInput, meta: SessionMeta): Promise<{ reset: true }> {
    const identifier = normalizeOtpIdentifier(input.channel, input.identifier);
    const where: Prisma.UserWhereInput =
      input.channel === 'EMAIL' ? { email: identifier } : { phone: identifier };
    const user = await this.prisma.user.findFirst({ where, include: USER_APPROVAL_INCLUDE });
    if (!user) {
      throw ApiException.badRequest('OTP_INVALID', 'Invalid or expired OTP');
    }
    if (user.status === 'SUSPENDED') {
      throw ApiException.forbidden('ACCOUNT_SUSPENDED', 'Your account is suspended. Contact support.');
    }
    if (user.status === 'DELETED') {
      throw ApiException.unauthorized('UNAUTHORIZED', 'Invalid account');
    }

    await this.otp.verify('RESET_PASSWORD', input.channel, identifier, input.otp);

    const rounds = getEnvNumber('BCRYPT_ROUNDS', 12);
    const passwordHash = await bcrypt.hash(input.newPassword, rounds);
    const now = new Date();

    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash,
        ...(input.channel === 'EMAIL'
          ? { emailVerifiedAt: user.emailVerifiedAt ?? now }
          : { phoneVerifiedAt: user.phoneVerifiedAt ?? now }),
      },
      include: USER_APPROVAL_INCLUDE,
    });

    await this.tokens.revokeAllForUser(user.id);
    await this.syncStatus(updated);
    void meta;

    await sendNotification(this.prisma, {
      userId: user.id,
      type: 'ACCOUNT',
      title: 'Password reset successful',
      body: 'Your Ghar Ka Khana password was reset. All other devices have been signed out.',
    });

    return { reset: true };
  }

  async changePassword(
    user: GatewayUser,
    input: ChangePasswordInput,
  ): Promise<{ changed: true }> {
    const existing = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!existing) throw ApiException.notFound('NOT_FOUND', 'User not found');
    if (!existing.passwordHash) {
      throw ApiException.badRequest(
        'VALIDATION_ERROR',
        'This account uses Google sign-in and has no password set. Use "Forgot password" with your email to set one.',
      );
    }
    const valid = await bcrypt.compare(input.currentPassword, existing.passwordHash);
    if (!valid) {
      throw ApiException.badRequest('VALIDATION_ERROR', 'Current password is incorrect');
    }
    if (await bcrypt.compare(input.newPassword, existing.passwordHash)) {
      throw ApiException.badRequest(
        'VALIDATION_ERROR',
        'New password must be different from the current password',
      );
    }
    const rounds = getEnvNumber('BCRYPT_ROUNDS', 12);
    const passwordHash = await bcrypt.hash(input.newPassword, rounds);
    await this.prisma.user.update({ where: { id: user.id }, data: { passwordHash } });
    await this.tokens.revokeAllForUser(user.id, user.sessionId);
    return { changed: true };
  }

  // ── Own profile ───────────────────────────────────────────────────────────

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        customerProfile: true,
        sellerProfile: true,
        deliveryProfile: true,
        wallet: { select: { balance: true, currency: true, isFrozen: true } },
      },
    });
    if (!user) throw ApiException.notFound('NOT_FOUND', 'User not found');

    const authUser = this.toAuthUser(user);
    const approvalShape: UserWithApprovals = {
      ...user,
      sellerProfile: user.sellerProfile ? { approvalStatus: user.sellerProfile.approvalStatus } : null,
      deliveryProfile: user.deliveryProfile
        ? {
            approvalStatus: user.deliveryProfile.approvalStatus,
            profilePhotoUrl: user.deliveryProfile.profilePhotoUrl,
          }
        : null,
    };
    const nextStep = await this.nextStepFor(approvalShape);
    const terms = await this.legal.termsStatus(user.id, user.role);

    return {
      user: authUser,
      nextStep,
      terms: {
        audience: terms.audience,
        accepted: terms.accepted,
        activeVersion: terms.activeVersion,
        acceptedVersion: terms.acceptedVersion,
        acceptedAt: terms.acceptedAt,
        title: terms.title,
      },
      wallet: user.wallet ? { balance: Number(user.wallet.balance), currency: user.wallet.currency, isFrozen: user.wallet.isFrozen } : null,
      profiles: {
        customer: user.customerProfile,
        seller: user.sellerProfile ? sanitizeSellerProfile(user.sellerProfile) : null,
        delivery: user.deliveryProfile ? sanitizeDeliveryProfile(user.deliveryProfile) : null,
      },
    };
  }

  async updateMe(
    userId: string,
    input: { name?: string; avatarUrl?: string },
  ) {
    const data: Prisma.UserUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.avatarUrl !== undefined) data.avatarUrl = input.avatarUrl;
    if (Object.keys(data).length > 0) {
      await this.prisma.user.update({ where: { id: userId }, data });
    }
    return this.getMe(userId);
  }

  // ── Admin reads needed elsewhere ──────────────────────────────────────────

  buildPaginated<T>(items: T[], total: number, page: number, limit: number): Paginated<T> {
    return buildPaginated(items, total, page, limit);
  }
}
