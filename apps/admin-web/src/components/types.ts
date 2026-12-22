import type { TermsAudience } from '@ghar-ka-khana/shared-types';

export interface Paginated<T> {
  items: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

export type AnyRecord = Record<string, any>;

export interface LegalDocumentRecord {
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

export const AUDIENCES: TermsAudience[] = [
  'CUSTOMER',
  'SELLER',
  'DELIVERY_PARTNER',
  'ADMIN',
];
