import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import {
  addressIdParamSchema,
  addressInputSchema,
  distanceQuerySchema,
  nearbyItemsQuerySchema,
  nearbySellersQuerySchema,
  riderLocationPingSchema,
  sellerDetailQuerySchema,
  sellerIdParamSchema,
  updateAddressSchema,
  type AddressInput,
  type NearbyItemsQuery,
  type NearbySellersQuery,
  type RiderLocationPing,
  type SellerDetailQuery,
  type UpdateAddressInput,
} from '@ghar-ka-khana/shared-types';
import { CurrentUser, Roles, ZodValidationPipe, type GatewayUser } from '@ghar-ka-khana/service-kit';
import { LocationService } from './location.service';

@Controller('location')
export class LocationController {
  constructor(private readonly location: LocationService) {}

  @Get('sellers/nearby')
  nearbySellers(
    @Query(new ZodValidationPipe(nearbySellersQuerySchema)) query: NearbySellersQuery,
  ) {
    return this.location.nearbySellers(query);
  }

  @Get('sellers/:sellerId')
  sellerDetail(
    @Param(new ZodValidationPipe(sellerIdParamSchema)) params: { sellerId: string },
    @Query(new ZodValidationPipe(sellerDetailQuerySchema)) query: SellerDetailQuery,
  ) {
    return this.location.sellerDetail(params.sellerId, query);
  }

  @Get('distance')
  distance(@Query(new ZodValidationPipe(distanceQuerySchema)) query: z.infer<typeof distanceQuerySchema>) {
    return this.location.distance(query);
  }

  @Get('nearby-items')
  nearbyItems(@Query(new ZodValidationPipe(nearbyItemsQuerySchema)) query: NearbyItemsQuery) {
    return this.location.nearbyItems(query);
  }

  @Get('addresses')
  @Roles('CUSTOMER')
  listAddresses(@CurrentUser() user: GatewayUser) {
    return this.location.listAddresses(user.id);
  }

  @Post('addresses')
  @Roles('CUSTOMER')
  createAddress(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(addressInputSchema)) input: AddressInput,
  ) {
    return this.location.createAddress(user.id, input);
  }

  @Patch('addresses/:addressId')
  @Roles('CUSTOMER')
  updateAddress(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(addressIdParamSchema)) params: { addressId: string },
    @Body(new ZodValidationPipe(updateAddressSchema)) input: UpdateAddressInput,
  ) {
    return this.location.updateAddress(user.id, params.addressId, input);
  }

  @Delete('addresses/:addressId')
  @Roles('CUSTOMER')
  deleteAddress(
    @CurrentUser() user: GatewayUser,
    @Param(new ZodValidationPipe(addressIdParamSchema)) params: { addressId: string },
  ) {
    return this.location.deleteAddress(user.id, params.addressId);
  }

  @Post('rider/ping')
  @Roles('DELIVERY_PARTNER')
  riderPing(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(riderLocationPingSchema)) ping: RiderLocationPing,
  ) {
    return this.location.recordRiderPing(user.id, ping);
  }
}
