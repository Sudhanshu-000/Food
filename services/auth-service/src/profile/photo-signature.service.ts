import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type {
  LivePhotoPurpose,
  PhotoUploadSignature,
  UserRole,
} from '@ghar-ka-khana/shared-types';
import {
  ApiException,
  getEnv,
  getEnvNumber,
  randomIdSuffix,
  type GatewayUser,
} from '@ghar-ka-khana/service-kit';

const PURPOSE_ROLES: Record<LivePhotoPurpose, UserRole[]> = {
  SELLER_PROFILE: ['SELLER'],
  KITCHEN_HYGIENE: ['SELLER'],
  GOVT_ID: ['SELLER'],
  FSSAI_CERTIFICATE: ['SELLER'],
  DISH_IMAGE: ['SELLER'],
  CUSTOMER_PROFILE: ['CUSTOMER'],
  RIDER_PROFILE: ['DELIVERY_PARTNER'],
  RIDER_LICENSE: ['DELIVERY_PARTNER'],
  RIDER_GOVT_ID: ['DELIVERY_PARTNER'],
};

/**
 * Issues short-lived Cloudinary signed-upload payloads for live camera captures.
 * The signed `context` embeds source=LIVE_CAMERA + the uploader id so uploads
 * are traceable; uploads without a fresh signature are rejected by Cloudinary.
 */
@Injectable()
export class PhotoSignatureService {
  sign(user: GatewayUser, purpose: LivePhotoPurpose): PhotoUploadSignature {
    const allowedRoles = PURPOSE_ROLES[purpose];
    if (!allowedRoles.includes(user.role)) {
      throw ApiException.forbidden(
        'FORBIDDEN',
        `Your role cannot upload photos for ${purpose}`,
      );
    }

    const cloudName = getEnv('CLOUDINARY_CLOUD_NAME');
    const apiKey = getEnv('CLOUDINARY_API_KEY');
    const apiSecret = getEnv('CLOUDINARY_API_SECRET');
    if (!cloudName || !apiKey || !apiSecret || cloudName.startsWith('your_')) {
      throw ApiException.internal('Cloudinary is not configured');
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const expiresIn = getEnvNumber('CLOUDINARY_SIGNED_UPLOAD_EXPIRY_SECONDS', 300);
    const rootFolder = getEnv('CLOUDINARY_UPLOAD_FOLDER') ?? 'ghar-ka-khana';
    const folder = `${rootFolder}/${purpose.toLowerCase()}`;
    const publicId = `${user.id}-${Date.now().toString(36)}-${randomIdSuffix(3)}`;
    const context = `source=LIVE_CAMERA|capturedBy=${user.id}|purpose=${purpose}`;

    // Cloudinary signs all params except file/api_key/signature in alphabetical order.
    const params: Record<string, string> = { context, folder, public_id: publicId, timestamp: String(timestamp) };
    const toSign = Object.keys(params)
      .sort()
      .map((key) => `${key}=${params[key]}`)
      .join('&');
    const signature = createHash('sha1').update(`${toSign}${apiSecret}`).digest('hex');

    return {
      cloudName,
      apiKey,
      timestamp,
      folder,
      publicId,
      context,
      signature,
      expiresIn,
    };
  }
}
