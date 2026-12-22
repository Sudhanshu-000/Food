export type ApprovalStatusValue = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

export interface DeliveryProfileLite {
  id: string;
  userId?: string;
  profilePhotoUrl: string;
  vehicleType: string;
  vehicleNumber: string | null;
  licensePhotoUrl: string;
  govtIdPhotoUrl: string | null;
  approvalStatus: ApprovalStatusValue;
  rejectionReason?: string | null;
  suspensionReason?: string | null;
  isOnline: boolean;
  ratingAverage: number | string;
  ratingCount: number;
  currentLatitude: number | null;
  currentLongitude: number | null;
  lastLocationAt: string | null;
  hasLicense?: boolean;
  hasGovtId?: boolean;
  hasPayoutDetails?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface DeliverySummary {
  deliveryProfileId: string;
  isOnline: boolean;
  ratingAverage: number;
  ratingCount: number;
  activeOrders: number;
  todayDelivered: number;
  todayEarnings: number;
  totalDelivered: number;
  totalEarnings: number;
}

export interface AvailableDeliveryOrder {
  id: string;
  orderNumber: string;
  status: string;
  pickupAreaName: string;
  pickupCity: string;
  dropAreaName: string;
  dropCity: string;
  distanceKm: number | null;
  riderEarning: number;
  amountToCollect: number;
  itemCount: number;
  createdAt: string;
}
