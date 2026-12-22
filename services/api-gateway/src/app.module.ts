import { Module } from '@nestjs/common';
import { RedisService } from '@ghar-ka-khana/service-kit';
import { GatewayController } from './gateway.controller';
import { GatewayService } from './gateway.service';

@Module({
  controllers: [GatewayController],
  providers: [RedisService, GatewayService],
})
export class AppModule {}
