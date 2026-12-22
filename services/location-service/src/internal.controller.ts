import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { riderLocationPingSchema } from '@ghar-ka-khana/shared-types';
import { InternalGuard, ZodValidationPipe } from '@ghar-ka-khana/service-kit';
import { LocationService } from './location.service';

const nearbyRidersQuerySchema = z.object({
  latitude: z.coerce.number().finite().min(-90).max(90),
  longitude: z.coerce.number().finite().min(-180).max(180),
  radiusMeters: z.coerce.number().int().min(100).max(10000).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const internalRiderPingSchema = riderLocationPingSchema.extend({ userId: z.string().uuid() });

@Controller('internal/location')
@UseGuards(InternalGuard)
export class InternalController {
  constructor(private readonly location: LocationService) {}

  @Get('riders/nearby')
  nearbyRiders(@Query(new ZodValidationPipe(nearbyRidersQuerySchema)) query: z.infer<typeof nearbyRidersQuerySchema>) {
    return this.location.nearbyRiders(query.latitude, query.longitude, query.radiusMeters, query.limit);
  }

  @Post('riders/ping')
  riderPing(@Body(new ZodValidationPipe(internalRiderPingSchema)) body: z.infer<typeof internalRiderPingSchema>) {
    const { userId, ...ping } = body;
    return this.location.recordRiderPing(userId, ping);
  }
}
