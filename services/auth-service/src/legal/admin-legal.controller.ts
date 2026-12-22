import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import {
  adminLegalListQuerySchema,
  legalDocumentIdParamSchema,
  publishLegalDocumentSchema,
  type LegalDocumentView,
  type PublishLegalDocumentInput,
  type TermsAudience,
} from '@ghar-ka-khana/shared-types';
import { CurrentUser, Roles, ZodValidationPipe, type GatewayUser } from '@ghar-ka-khana/service-kit';
import { LegalService } from './legal.service';

@Controller('admin/legal-documents')
@Roles('ADMIN', 'SUPER_ADMIN')
export class AdminLegalController {
  constructor(private readonly legal: LegalService) {}

  @Get()
  list(
    @Query(new ZodValidationPipe(adminLegalListQuerySchema))
    query: z.infer<typeof adminLegalListQuerySchema>,
  ): Promise<LegalDocumentView[]> {
    return this.legal.listDocuments(query.audience);
  }

  @Post()
  publish(
    @CurrentUser() admin: GatewayUser,
    @Body(new ZodValidationPipe(publishLegalDocumentSchema)) input: PublishLegalDocumentInput,
  ): Promise<LegalDocumentView> {
    return this.legal.publishDocument(admin.id, input);
  }

  @Post(':documentId/activate')
  activate(
    @CurrentUser() admin: GatewayUser,
    @Param(new ZodValidationPipe(legalDocumentIdParamSchema)) params: { documentId: string },
  ): Promise<LegalDocumentView> {
    return this.legal.activateDocument(admin.id, params.documentId);
  }

  @Get('audiences')
  audiences(): { audiences: readonly TermsAudience[] } {
    return { audiences: ['CUSTOMER', 'SELLER', 'DELIVERY_PARTNER', 'ADMIN'] as const };
  }
}
