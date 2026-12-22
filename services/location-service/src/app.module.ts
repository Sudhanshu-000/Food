import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PrismaService, RedisService, RolesGuard } from '@ghar-ka-khana/service-kit';
import { HealthController } from './health.controller';
import { InternalController } from './internal.controller';
import { LocationController } from './location.controller';
import { LocationService } from './location.service';

@Module({
  controllers: [HealthController, LocationController, InternalController],
  providers: [PrismaService, RedisService, { provide: APP_GUARD, useClass: RolesGuard }, LocationService],
})
export class AppModule {}
