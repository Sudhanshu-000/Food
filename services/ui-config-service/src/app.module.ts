import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PrismaService, RolesGuard } from '@ghar-ka-khana/service-kit';
import { HealthController } from './health.controller';
import { AdminUiConfigController, UiConfigController } from './ui-config.controller';
import { UiConfigService } from './ui-config.service';

@Module({
  controllers: [HealthController, UiConfigController, AdminUiConfigController],
  providers: [PrismaService, { provide: APP_GUARD, useClass: RolesGuard }, UiConfigService],
})
export class AppModule {}
