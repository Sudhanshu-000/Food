import { Body, Controller, Get, Patch, Post, Req, Res } from '@nestjs/common';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  googleOAuthSchema,
  loginSchema,
  logoutSchema,
  refreshTokenSchema,
  registerSchema,
  resetPasswordSchema,
  sendOtpSchema,
  updateProfileSchema,
  verifyOtpSchema,
  verifyPhoneFirebaseSchema,
  type AuthSessionPayload,
  type ChangePasswordInput,
  type ForgotPasswordInput,
  type GoogleOAuthInput,
  type LoginInput,
  type RefreshTokenInput,
  type RegisterInput,
  type ResetPasswordInput,
  type SendOtpInput,
  type UpdateProfileInput,
  type VerifyOtpInput,
  type VerifyPhoneFirebaseInput,
} from '@ghar-ka-khana/shared-types';
import {
  CurrentUser,
  getEnv,
  getEnvBool,
  parseDurationSeconds,
  validateWithSchema,
  ZodValidationPipe,
  type GatewayUser,
} from '@ghar-ka-khana/service-kit';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import type { SessionMeta } from './token.service';

type CookieRequest = Request & { cookies?: Record<string, string | undefined> };

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  private meta(req: Request): SessionMeta {
    return {
      userAgent: req.headers['user-agent'],
      ipAddress: req.ip ?? req.socket.remoteAddress,
    };
  }

  private cookie(req: Request, name: string): string | undefined {
    return (req as CookieRequest).cookies?.[name];
  }

  private refreshCookieName(): string {
    return getEnv('REFRESH_COOKIE_NAME') ?? 'gkk_refresh_token';
  }

  private accessCookieName(): string {
    return getEnv('ACCESS_COOKIE_NAME') ?? 'gkk_access_token';
  }

  private cookieBase() {
    const sameSiteRaw = (getEnv('COOKIE_SAME_SITE') ?? 'lax').toLowerCase();
    const sameSite: 'lax' | 'strict' | 'none' =
      sameSiteRaw === 'strict' || sameSiteRaw === 'none' ? sameSiteRaw : 'lax';
    const domain = getEnv('COOKIE_DOMAIN');
    return {
      httpOnly: true,
      secure: getEnvBool('COOKIE_SECURE', false),
      sameSite,
      path: '/',
      ...(domain && domain !== 'localhost' ? { domain } : {}),
    };
  }

  private setAuthCookies(res: Response, payload: AuthSessionPayload): void {
    const base = this.cookieBase();
    const refreshMaxAgeSeconds = parseDurationSeconds(getEnv('JWT_REFRESH_EXPIRES_IN'), 30 * 86_400);
    res.cookie(this.accessCookieName(), payload.tokens.accessToken, {
      ...base,
      maxAge: payload.tokens.expiresIn * 1000,
    });
    res.cookie(this.refreshCookieName(), payload.refreshToken, {
      ...base,
      maxAge: refreshMaxAgeSeconds * 1000,
    });
  }

  private clearAuthCookies(res: Response): void {
    const base = this.cookieBase();
    res.clearCookie(this.accessCookieName(), base);
    res.clearCookie(this.refreshCookieName(), base);
  }

  @Post('register')
  async register(
    @Body(new ZodValidationPipe(registerSchema)) input: RegisterInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const payload = await this.auth.register(input, this.meta(req));
    this.setAuthCookies(res, payload);
    return payload;
  }

  @Post('login')
  async login(
    @Body(new ZodValidationPipe(loginSchema)) input: LoginInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const payload = await this.auth.login(input, this.meta(req));
    this.setAuthCookies(res, payload);
    return payload;
  }

  @Post('otp/send')
  sendOtp(@Body(new ZodValidationPipe(sendOtpSchema)) input: SendOtpInput) {
    return this.auth.sendOtp(input);
  }

  @Post('otp/verify')
  async verifyOtp(
    @Body(new ZodValidationPipe(verifyOtpSchema)) input: VerifyOtpInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.verifyOtp(input, this.meta(req));
    if ('tokens' in result) {
      this.setAuthCookies(res, result);
    }
    return result;
  }

  @Post('verify-phone/firebase')
  async verifyPhoneFirebase(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(verifyPhoneFirebaseSchema)) input: VerifyPhoneFirebaseInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const payload = await this.auth.verifyPhoneWithFirebase(user.id, input, this.meta(req));
    this.setAuthCookies(res, payload);
    return payload;
  }

  @Post('refresh')
  async refresh(
    @Body() raw: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const input = validateWithSchema(refreshTokenSchema, raw ?? {}) as RefreshTokenInput;
    const payload = await this.auth.refresh(
      input,
      this.cookie(req, this.refreshCookieName()),
      this.meta(req),
    );
    this.setAuthCookies(res, payload);
    return payload;
  }

  @Post('forgot-password')
  forgotPassword(@Body(new ZodValidationPipe(forgotPasswordSchema)) input: ForgotPasswordInput) {
    return this.auth.forgotPassword(input);
  }

  @Post('reset-password')
  resetPassword(
    @Body(new ZodValidationPipe(resetPasswordSchema)) input: ResetPasswordInput,
    @Req() req: Request,
  ) {
    return this.auth.resetPassword(input, this.meta(req));
  }

  @Post('google')
  async google(
    @Body(new ZodValidationPipe(googleOAuthSchema)) input: GoogleOAuthInput,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const payload = await this.auth.googleOAuth(input, this.meta(req));
    this.setAuthCookies(res, payload);
    return payload;
  }

  @Post('logout')
  async logout(
    @CurrentUser() user: GatewayUser,
    @Body() raw: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const input = validateWithSchema(logoutSchema, raw ?? {}) as {
      refreshToken?: string;
      allDevices: boolean;
    };
    const result = await this.auth.logout(user, input, this.cookie(req, this.refreshCookieName()));
    this.clearAuthCookies(res);
    return result;
  }

  @Post('change-password')
  changePassword(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(changePasswordSchema)) input: ChangePasswordInput,
  ) {
    return this.auth.changePassword(user, input);
  }

  @Get('me')
  getMe(@CurrentUser() user: GatewayUser) {
    return this.auth.getMe(user.id);
  }

  @Patch('me')
  updateMe(
    @CurrentUser() user: GatewayUser,
    @Body(new ZodValidationPipe(updateProfileSchema)) input: UpdateProfileInput,
  ) {
    return this.auth.updateMe(user.id, input);
  }
}
