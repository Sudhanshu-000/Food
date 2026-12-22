import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AllExceptionsFilter, EnvelopeInterceptor, servicePort } from '@ghar-ka-khana/service-kit';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['log', 'warn', 'error'],
    rawBody: true,
  });
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.useGlobalInterceptors(new EnvelopeInterceptor());
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();

  const port = servicePort('PAYMENT_COUPON_SERVICE_PORT', 4004);
  await app.listen(port);
  new Logger('PaymentCouponService').log(`payment-coupon-service listening on :${port}`);
}

void bootstrap();
