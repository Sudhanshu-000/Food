import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { InternalGuard, ZodValidationPipe } from '@ghar-ka-khana/service-kit';
import { GatewayService } from './gateway.service';

const broadcastSchema = z.object({
  rooms: z.array(z.string().trim().min(1).max(120)).min(1).max(50),
  event: z.string().trim().min(1).max(80).regex(/^[a-zA-Z0-9:_-]+$/),
  data: z.record(z.unknown()).default({}),
});

@Controller()
export class GatewayController {
  constructor(private readonly gateway: GatewayService) {}

  @Get('health')
  health() {
    return {
      service: 'api-gateway',
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }

  /** Service-to-service realtime broadcast endpoint (called by order-service etc.). */
  @Post('internal/broadcast')
  @UseGuards(InternalGuard)
  broadcast(@Body(new ZodValidationPipe(broadcastSchema)) input: z.infer<typeof broadcastSchema>) {
    return this.gateway.broadcast(input.rooms, input.event, input.data);
  }
}
