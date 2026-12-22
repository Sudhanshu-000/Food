import { z } from 'zod';
import { indianMobileSchema, uuidSchema } from './common';
import { TICKET_PRIORITIES, TICKET_STATUSES } from './enums';

export const createSupportTicketSchema = z.object({
  subject: z.string().trim().min(5).max(150),
  description: z.string().trim().min(10).max(2000),
  category: z
    .enum(['GENERAL', 'ORDER', 'PAYMENT', 'REFUND', 'ACCOUNT', 'DELIVERY', 'SELLER', 'OTHER'])
    .default('GENERAL'),
  orderId: uuidSchema.optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']).default('MEDIUM'),
});
export type CreateSupportTicketInput = z.infer<typeof createSupportTicketSchema>;

export const addTicketMessageSchema = z.object({
  body: z.string().trim().min(1).max(2000),
  isInternal: z.boolean().optional().default(false),
});

export const updateTicketSchema = z.object({
  status: z.enum(TICKET_STATUSES).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  assignedToId: uuidSchema.optional(),
  resolution: z.string().trim().max(2000).optional(),
});

export const supportTicketQuerySchema = z.object({
  status: z.enum(TICKET_STATUSES).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const ticketIdParamSchema = z.object({ ticketId: uuidSchema });

/** Role-based click-to-call directory entry returned to clients. */
export interface CallContact {
  role: 'CUSTOMER' | 'SELLER' | 'DELIVERY_PARTNER' | 'ADMIN_SUPPORT';
  name: string | null;
  /** Real number, or a masked virtual number when masked calling is enabled. */
  phone: string;
  /** True when `phone` is a masked/proxy number. */
  isMasked: boolean;
  /** Optional label such as "Rider", "Kitchen", "Support". */
  label: string;
}

/**
 * Calling permission matrix — enforced by the backend before returning a number.
 * Delivery boy -> Customer, Seller, Admin support.
 * Customer     -> Delivery boy, Admin support.
 * Seller       -> Delivery boy, Admin support.
 */
export const CALL_PERMISSIONS: Record<string, Array<CallContact['role']>> = {
  DELIVERY_PARTNER: ['CUSTOMER', 'SELLER', 'ADMIN_SUPPORT'],
  CUSTOMER: ['DELIVERY_PARTNER', 'ADMIN_SUPPORT'],
  SELLER: ['DELIVERY_PARTNER', 'ADMIN_SUPPORT'],
};

export const callContactQuerySchema = z.object({
  /** The order connecting caller and callee. */
  orderId: uuidSchema,
  targetRole: z.enum(['CUSTOMER', 'SELLER', 'DELIVERY_PARTNER', 'ADMIN_SUPPORT']),
});
export type CallContactQuery = z.infer<typeof callContactQuerySchema>;

export const adminSupportContactSchema = z.object({
  supportPhone: indianMobileSchema,
});
