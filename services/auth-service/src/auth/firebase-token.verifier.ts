import { Injectable } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ApiException, getEnv, normalizeIndianPhone } from '@ghar-ka-khana/service-kit';

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

export interface FirebasePhoneIdentity {
  firebaseUid: string;
  phone: string;
  email: string | null;
  name: string | null;
}

/**
 * Verifies Firebase Phone Auth ID tokens (client-side OTP flow).
 * The token is checked against Google's JWKS, the project issuer and audience,
 * and must carry a `phone_number` claim.
 */
@Injectable()
export class FirebaseTokenVerifier {
  async verify(idToken: string): Promise<FirebasePhoneIdentity> {
    const projectId = getEnv('FIREBASE_PROJECT_ID');
    if (!projectId || projectId.startsWith('your-')) {
      throw ApiException.internal('Firebase Phone Auth is not configured');
    }

    try {
      const { payload } = await jwtVerify(idToken, FIREBASE_JWKS, {
        issuer: `https://securetoken.google.com/${projectId}`,
        audience: projectId,
      });

      if (!payload.sub || !payload.phone_number || typeof payload.phone_number !== 'string') {
        throw new Error('Firebase token is missing a verified phone number');
      }

      return {
        firebaseUid: String(payload.sub),
        phone: normalizeIndianPhone(payload.phone_number),
        email: typeof payload.email === 'string' ? payload.email.toLowerCase() : null,
        name: typeof payload.name === 'string' ? payload.name : null,
      };
    } catch (error) {
      if (error instanceof ApiException) throw error;
      throw ApiException.unauthorized(
        'UNAUTHORIZED',
        'Firebase phone verification token is invalid or expired',
      );
    }
  }
}
