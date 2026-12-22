import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import {
  acceptTermsSchema,
  legalAudienceParamSchema,
  type AcceptTermsInput,
  type LegalTermsResponse,
  type TermsAudience,
} from '@ghar-ka-khana/shared-types';
import { CurrentUser, Roles, ZodValidationPipe, type GatewayUser } from '@ghar-ka-khana/service-kit';
import { LegalService } from './legal.service';

interface RequestLike {
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
}

@Controller('legal')
export class LegalController {
  constructor(private readonly legal: LegalService) {}

  @Get('terms/:audience')
  @Roles('CUSTOMER', 'SELLER', 'DELIVERY_PARTNER', 'ADMIN', 'SUPER_ADMIN')
  getTerms(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(legalAudienceParamSchema)) params: { audience: TermsAudience },
  ): Promise<LegalTermsResponse> {
    return this.legal.getTermsForUser(user.id, user.role, params.audience);
  }

  @Post('terms/accept')
  @Roles('CUSTOMER', 'SELLER', 'DELIVERY_PARTNER', 'ADMIN', 'SUPER_ADMIN')
  acceptTerms(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(acceptTermsSchema)) input: AcceptTermsInput,
    @Req() req: RequestLike,
  ): Promise<LegalTermsResponse> {
    const forwarded = req.headers?.['x-forwarded-for'];
    const forwardedIp = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    const ipAddress = (forwardedIp?.split(',')[0]?.trim() || req.ip || '').slice(0, 64);
    const uaHeader = req.headers?.['user-agent'];
    const userAgent = Array.isArray(uaHeader) ? uaHeader[0] : uaHeader;
    return this.legal.acceptTerms(user.id, user.role, input, {
      ipAddress: ipAddress || undefined,
      userAgent: userAgent || undefined,
    });
  }
}
