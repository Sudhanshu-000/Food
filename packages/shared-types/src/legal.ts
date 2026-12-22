import { z } from 'zod';
import type { UserRole } from './enums';

/**
 * Terms & Conditions audiences. Each audience has its own versioned legal
 * document that admins can completely customise from the admin dashboard.
 */
export const TERMS_AUDIENCES = ['CUSTOMER', 'SELLER', 'DELIVERY_PARTNER', 'ADMIN'] as const;
export type TermsAudience = (typeof TERMS_AUDIENCES)[number];

export const TERMS_AUDIENCE_LABELS: Record<TermsAudience, string> = {
  CUSTOMER: 'Customer (client)',
  SELLER: 'Home chef (seller)',
  DELIVERY_PARTNER: 'Delivery partner',
  ADMIN: 'Admin & support',
};

export function termsAudienceForRole(role: UserRole | string): TermsAudience {
  switch (role) {
    case 'SELLER':
      return 'SELLER';
    case 'DELIVERY_PARTNER':
      return 'DELIVERY_PARTNER';
    case 'ADMIN':
    case 'SUPER_ADMIN':
      return 'ADMIN';
    default:
      return 'CUSTOMER';
  }
}

export const termsAudienceSchema = z.enum(TERMS_AUDIENCES);

export const publishLegalDocumentSchema = z.object({
  audience: termsAudienceSchema,
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(140),
  summary: z.string().trim().max(400).optional(),
  content: z.string().trim().min(20, 'Terms content must be at least 20 characters').max(60000),
});
export type PublishLegalDocumentInput = z.infer<typeof publishLegalDocumentSchema>;

export const acceptTermsSchema = z.object({
  audience: termsAudienceSchema,
  version: z.number().int().min(1),
});
export type AcceptTermsInput = z.infer<typeof acceptTermsSchema>;

export const adminLegalListQuerySchema = z.object({
  audience: termsAudienceSchema.optional(),
});

export const legalDocumentIdParamSchema = z.object({ documentId: z.string().uuid() });

export const legalAudienceParamSchema = z.object({ audience: termsAudienceSchema });

export interface LegalDocumentView {
  id: string;
  audience: TermsAudience;
  version: number;
  title: string;
  summary: string | null;
  content: string;
  isActive: boolean;
  effectiveAt: string;
  publishedAt: string;
  updatedAt: string;
  publishedBy?: { id: string; name: string | null; email: string | null } | null;
  acceptanceCount?: number;
}

export interface LegalTermsResponse {
  audience: TermsAudience;
  title: string;
  summary: string | null;
  version: number;
  content: string;
  effectiveAt: string;
  updatedAt: string;
  /** True when the signed-in user accepted the currently active version. */
  accepted: boolean;
  acceptedVersion: number | null;
  acceptedAt: string | null;
  /** True when the user must accept the active version before continuing. */
  needsAcceptance: boolean;
}

export interface TermsStatusSummary {
  audience: TermsAudience;
  accepted: boolean;
  activeVersion: number;
  acceptedVersion: number | null;
  acceptedAt: string | null;
  title: string;
  documentId: string;
}

export const CUSTOMER_DIETARY_PREFERENCES = ['VEG', 'NON_VEG', 'JAIN', 'VEGAN'] as const;
export const CUSTOMER_GENDERS = ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'] as const;

/** Customer profile onboarding step (shown right after accepting T&C). */
export const upsertCustomerProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    profilePhotoUrl: z.string().url().optional(),
    dietaryPreference: z.enum(CUSTOMER_DIETARY_PREFERENCES),
    gender: z.enum(CUSTOMER_GENDERS).optional(),
    /** YYYY-MM-DD */
    dateOfBirth: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format')
      .optional(),
    preferredLanguage: z.string().trim().min(2).max(20).default('en'),
  })
  .strict();
export type UpsertCustomerProfileInput = z.infer<typeof upsertCustomerProfileSchema>;
