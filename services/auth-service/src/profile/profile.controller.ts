import { Body, Controller, Post, Put } from '@nestjs/common';
import {
  requestPhotoUploadSignatureSchema,
  upsertCustomerProfileSchema,
  upsertDeliveryProfileSchema,
  upsertSellerProfileSchema,
  type RequestPhotoUploadSignatureInput,
  type UpsertCustomerProfileInput,
  type UpsertDeliveryProfileInput,
  type UpsertSellerProfileInput,
} from '@ghar-ka-khana/shared-types';
import { CurrentUser, Roles, ZodValidationPipe, type GatewayUser } from '@ghar-ka-khana/service-kit';
import { AuthService } from '../auth/auth.service';
import { PhotoSignatureService } from './photo-signature.service';
import { ProfileService } from './profile.service';

@Controller('auth')
export class ProfileController {
  constructor(
    private readonly auth: AuthService,
    private readonly profiles: ProfileService,
    private readonly photoSignatures: PhotoSignatureService,
  ) {}

  @Put('customer/profile')
  @Roles('CUSTOMER')
  upsertCustomerProfile(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(upsertCustomerProfileSchema)) input: UpsertCustomerProfileInput,
  ) {
    return this.profiles.upsertCustomerProfile(user.id, input);
  }

  @Post('seller/kyc')
  @Roles('SELLER')
  upsertSellerKyc(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(upsertSellerProfileSchema)) input: UpsertSellerProfileInput,
  ) {
    return this.profiles.upsertSellerProfile(user.id, input);
  }

  @Post('rider/kyc')
  @Roles('DELIVERY_PARTNER')
  upsertRiderKyc(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(upsertDeliveryProfileSchema)) input: UpsertDeliveryProfileInput,
  ) {
    return this.profiles.upsertDeliveryProfile(user.id, input);
  }

  @Post('photos/sign')
  signPhotoUpload(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(requestPhotoUploadSignatureSchema))
    input: RequestPhotoUploadSignatureInput,
  ) {
    return this.photoSignatures.sign(user, input.purpose);
  }
}
