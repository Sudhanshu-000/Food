import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import express from 'express';
import { servicePort } from '@ghar-ka-khana/service-kit';
import { AppModule } from './app.module';
import { GatewayService } from './gateway.service';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false,
    logger: ['log', 'warn', 'error'],
  });
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Body parser ONLY for the gateway-local broadcast endpoint. All proxied routes
  // (including the Razorpay webhook) stream raw bytes untouched so HMAC checks pass.
  const jsonParser = express.json({ limit: '256kb' });
  app.use((req: Request, res: Response, next: NextFunction) => {
    const path = (req.path || '/').replace(/\/+$/, '') || '/';
    if (path === '/internal/broadcast') {
      jsonParser(req, res, next);
      return;
    }
    next();
  });

  const gateway = app.get(GatewayService);
  app.use(gateway.createMiddleware());
  app.enableShutdownHooks();

  const port = servicePort('GATEWAY_PORT', 8080);
  await app.listen(port);
  gateway.attachRealtime(app.getHttpServer());
  new Logger('Gateway').log(`api-gateway listening on :${port}`);
}

void bootstrap();
