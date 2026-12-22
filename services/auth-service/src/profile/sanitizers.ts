import type { DeliveryProfile, SellerProfile } from '@ghar-ka-khana/database';

/**
 * Strips AES-256-GCM ciphertexts from seller profiles before returning them to
 * clients/admins. Only boolean "has..." flags are exposed.
 */
export function sanitizeSellerProfile(profile: SellerProfile) {
  const { govtIdNumberEncrypted, ...rest } = profile;
  return { ...rest, hasGovtId: Boolean(govtIdNumberEncrypted) };
}

export function sanitizeDeliveryProfile(profile: DeliveryProfile) {
  const {
    licenseNumberEncrypted,
    govtIdNumberEncrypted,
    upiIdEncrypted,
    bankAccountEncrypted,
    bankIfscEncrypted,
    ...rest
  } = profile;
  return {
    ...rest,
    hasLicense: Boolean(licenseNumberEncrypted),
    hasGovtId: Boolean(govtIdNumberEncrypted),
    hasPayoutDetails: Boolean(upiIdEncrypted || (bankAccountEncrypted && bankIfscEncrypted)),
  };
}

export type SafeSellerProfile = ReturnType<typeof sanitizeSellerProfile>;
export type SafeDeliveryProfile = ReturnType<typeof sanitizeDeliveryProfile>;
