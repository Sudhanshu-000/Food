import { z } from 'zod';
import { emailSchema, indianMobileSchema, otpSchema, uuidSchema } from './common';
import { USER_ROLES, USER_STATUSES } from './enums';

/** Password policy: 8–72 chars, upper + lower + digit + special. */
export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .regex(/[a-z]/, 'Include at least one lowercase letter')
  .regex(/[A-Z]/, 'Include at least one uppercase letter')
  .regex(/[0-9]/, 'Include at least one number')
  .regex(/[^A-Za-z0-9]/, 'Include at least one special character');

export const OTP_CHANNELS = ['MOBILE', 'EMAIL'] as const;
export type OtpChannel = (typeof OTP_CHANNELS)[number];

export const OTP_PURPOSES = [
  'REGISTRATION',
  'LOGIN',
  'RESET_PASSWORD',
  'CHANGE_CONTACT',
] as const;
export type OtpPurpose = (typeof OTP_PURPOSES)[number];

export const selfRegistrableRoleSchema = z.enum(['CUSTOMER', 'SELLER', 'DELIVERY_PARTNER']);

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: emailSchema,
  phone: indianMobileSchema,
  password: passwordSchema,
  role: selfRegistrableRoleSchema.optional().default('CUSTOMER'),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z
  .object({
    /** Email OR 10-digit mobile number. */
    identifier: z.string().trim().min(3),
    password: z.string().min(1, 'Password is required'),
    deviceId: z.string().optional(),
  })
  .strict();
export type LoginInput = z.infer<typeof loginSchema>;

export const sendOtpSchema = z.object({
  channel: z.enum(OTP_CHANNELS),
  /** Email address for EMAIL channel, 10-digit mobile for MOBILE channel. */
  identifier: z.string().trim().min(3),
  purpose: z.enum(OTP_PURPOSES),
});
export type SendOtpInput = z.infer<typeof sendOtpSchema>;

export const verifyOtpSchema = z.object({
  channel: z.enum(OTP_CHANNELS),
  identifier: z.string().trim().min(3),
  otp: otpSchema,
  purpose: z.enum(OTP_PURPOSES),
});
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;

export const forgotPasswordSchema = z.object({
  channel: z.enum(OTP_CHANNELS),
  identifier: z.string().trim().min(3),
});
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  channel: z.enum(['MOBILE', 'EMAIL']),
  identifier: z.string().trim().min(3),
  otp: otpSchema,
  newPassword: passwordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/** Mobile app / web sends the Google `id_token` obtained from Google OAuth. */
export const googleOAuthSchema = z.object({
  idToken: z.string().min(10),
  role: selfRegistrableRoleSchema.optional().default('CUSTOMER'),
});
export type GoogleOAuthInput = z.infer<typeof googleOAuthSchema>;

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(20).optional(),
});
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;

export const logoutSchema = z.object({
  refreshToken: z.string().min(20).optional(),
  allDevices: z.boolean().optional().default(false),
});

// ── Response DTOs ────────────────────────────────────────────────────────────

export interface AuthTokens {
  accessToken: string;
  /** Seconds until accessToken expires. */
  expiresIn: number;
  tokenType: 'Bearer';
}

export interface AuthenticatedUser {
  id: string;
  role: (typeof USER_ROLES)[number];
  name: string | null;
  email: string | null;
  phone: string | null;
  avatarUrl: string | null;
  emailVerified: boolean;
  phoneVerified: boolean;
  status: string;
  /** Present for SELLER: PENDING | APPROVED | REJECTED | SUSPENDED. */
  sellerApprovalStatus?: string | null;
  /** Present for DELIVERY_PARTNER. */
  deliveryApprovalStatus?: string | null;
}

export interface AuthSessionResponse {
  user: AuthenticatedUser;
  tokens: AuthTokens;
  /** Only returned right after registration: what the client must verify next. */
  nextStep?:
    | 'VERIFY_MOBILE'
    | 'VERIFY_EMAIL'
    | 'ACCEPT_TERMS'
    | 'COMPLETE_CUSTOMER_PROFILE'
    | 'COMPLETE_SELLER_PROFILE'
    | 'COMPLETE_DELIVERY_PROFILE'
    | 'WAIT_FOR_ADMIN_APPROVAL'
    | 'DONE';
}

/** JWT access-token payload (verified by the API gateway). */
export interface AccessTokenPayload {
  sub: string;
  role: (typeof USER_ROLES)[number];
  sid: string;
  typ: 'access';
  iat?: number;
  exp?: number;
}

export interface RefreshTokenPayload {
  sub: string;
  sid: string;
  typ: 'refresh';
  iat?: number;
  exp?: number;
}

/** Internal header forwarded by the gateway to downstream services. */
export const GATEWAY_HEADERS = {
  USER_ID: 'x-gkk-user-id',
  USER_ROLE: 'x-gkk-user-role',
  SESSION_ID: 'x-gkk-session-id',
  REQUEST_ID: 'x-gkk-request-id',
  INTERNAL_TOKEN: 'x-gkk-internal-token',
} as const;

export const userIdParamSchema = z.object({ userId: uuidSchema });

/** After Google sign-in / registration, verify the mobile via Firebase Phone Auth. */
export const verifyPhoneFirebaseSchema = z.object({
  idToken: z.string().min(20),
});
export type VerifyPhoneFirebaseInput = z.infer<typeof verifyPhoneFirebaseSchema>;

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    avatarUrl: z.string().url().optional(),
  })
  .strict();
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

/** Admin: create a user account directly with verified contact details. */
export const adminCreateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    email: emailSchema,
    phone: indianMobileSchema,
    password: passwordSchema,
    role: z.enum(['CUSTOMER', 'SELLER', 'DELIVERY_PARTNER', 'ADMIN']).default('CUSTOMER'),
    status: z.enum(USER_STATUSES).default('ACTIVE'),
    emailVerified: z.boolean().default(true),
    phoneVerified: z.boolean().default(true),
  })
  .strict();
export type AdminCreateUserInput = z.infer<typeof adminCreateUserSchema>;

/** Admin: edit any user's basic profile or status to resolve support issues. */
export const adminUpdateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    email: emailSchema.optional(),
    phone: indianMobileSchema.optional(),
    avatarUrl: z.string().url().optional(),
    status: z.enum(USER_STATUSES).optional(),
  })
  .strict();
export type AdminUpdateUserInput = z.infer<typeof adminUpdateUserSchema>;

export const adminResetPasswordSchema = z.object({ newPassword: passwordSchema });

export const adminUserListQuerySchema = z.object({
  role: z.enum(USER_ROLES).optional(),
  status: z.enum(USER_STATUSES).optional(),
  search: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const approvalQueueQuerySchema = z.object({
  approvalStatus: z.enum(['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED']).optional(),
  search: z.string().trim().min(1).max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export interface AuthSessionPayload {
  user: AuthenticatedUser;
  tokens: AuthTokens;
  /** Refresh token is returned in the body for mobile; web also gets an HTTP-only cookie. */
  refreshToken: string;
  nextStep?: AuthSessionResponse['nextStep'];
}

export interface OtpDispatchResult {
  channel: OtpChannel;
  identifierMasked: string;
  sent: boolean;
  /** True when the OTP reached the provider (Resend / SMS webhook). */
  delivered?: boolean;
  /** True when the client must run Firebase Phone Auth instead of waiting for SMS. */
  requiresFirebase?: boolean;
  message?: string;
  ttlSeconds?: number;
  resendAfterSeconds?: number;
  /** Only present in non-production when no provider is configured (dev convenience). */
  devOtp?: string;
}

export interface RegisterResponse extends AuthSessionPayload {
  verification: {
    email: OtpDispatchResult;
    mobile: OtpDispatchResult;
  };
}

export interface ForgotPasswordResponse {
  sent: boolean;
  channel: OtpChannel;
  message: string;
  identifierMasked?: string;
  requiresFirebase?: boolean;
  ttlSeconds?: number;
  resendAfterSeconds?: number;
  devOtp?: string;
}
