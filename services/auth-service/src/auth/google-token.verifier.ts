import { Injectable } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ApiException, getEnv, getEnvList } from '@ghar-ka-khana/service-kit';

const GOOGLE_JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));

export interface GoogleIdentity {
  googleId: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
  picture: string | null;
}

/** Verifies Google OAuth `id_token`s against Google's rotating JWKS. */
@Injectable()
export class GoogleTokenVerifier {
  async verifyIdToken(idToken: string): Promise<GoogleIdentity> {
    const audiences = [
      getEnv('GOOGLE_CLIENT_ID'),
      ...getEnvList('GOOGLE_OAUTH_ALLOWED_CLIENT_IDS'),
    ].filter((value): value is string => Boolean(value));

    if (audiences.length === 0) {
      throw ApiException.internal('Google OAuth is not configured');
    }

    try {
      const { payload } = await jwtVerify(idToken, GOOGLE_JWKS, {
        issuer: ['https://accounts.google.com', 'accounts.google.com'],
        audience: audiences,
      });

      const email = typeof payload.email === 'string' ? payload.email.toLowerCase() : null;
      if (!email || !payload.sub) {
        throw new Error('Google token is missing email/sub');
      }

      const emailVerified =
        payload.email_verified === true || payload.email_verified === 'true';

      return {
        googleId: String(payload.sub),
        email,
        emailVerified,
        name: typeof payload.name === 'string' ? payload.name : null,
        picture: typeof payload.picture === 'string' ? payload.picture : null,
      };
    } catch (error) {
      if (error instanceof ApiException) throw error;
      throw ApiException.unauthorized('UNAUTHORIZED', 'Google sign-in token is invalid or expired');
    }
  }
}
