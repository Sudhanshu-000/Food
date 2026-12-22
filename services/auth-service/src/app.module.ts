import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { PrismaService, RedisService, RolesGuard } from '@ghar-ka-khana/service-kit';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { FirebaseTokenVerifier } from './auth/firebase-token.verifier';
import { GoogleTokenVerifier } from './auth/google-token.verifier';
import { MailService } from './auth/mail.service';
import { OtpService } from './auth/otp.service';
import { SmsService } from './auth/sms.service';
import { TokenService } from './auth/token.service';
import { AdminController } from './admin/admin.controller';
import { AdminService } from './admin/admin.service';
import { HealthController } from './health.controller';
import { AdminLegalController } from './legal/admin-legal.controller';
import { LegalController } from './legal/legal.controller';
import { LegalService } from './legal/legal.service';
import { PhotoSignatureService } from './profile/photo-signature.service';
import { ProfileController } from './profile/profile.controller';
import { ProfileService } from './profile/profile.service';

@Module({
  controllers: [
    HealthController,
    AuthController,
    ProfileController,
    AdminController,
    LegalController,
    AdminLegalController,
  ],
  providers: [
    PrismaService,
    RedisService,
    { provide: APP_GUARD, useClass: RolesGuard },
    AuthService,
    TokenService,
    OtpService,
    MailService,
    SmsService,
    GoogleTokenVerifier,
    FirebaseTokenVerifier,
    ProfileService,
    PhotoSignatureService,
    AdminService,
    LegalService,
  ],
})
export class AppModule {}
