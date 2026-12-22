export type ApprovalStatusValue = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

export interface SellerProfileLite {
  id: string;
  kitchenName: string;
  ownerDisplayName: string;
  bio: string | null;
  kitchenPhotoUrl: string;
  profilePhotoUrl: string | null;
  approvalStatus: ApprovalStatusValue;
  rejectionReason?: string | null;
  kitchenStatus: 'ONLINE' | 'OFFLINE';
  isAcceptingOrders: boolean;
  addressLine1: string;
  addressLine2: string | null;
  landmark: string | null;
  areaName: string;
  city: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  opensAt: string | null;
  closesAt: string | null;
  prepTimeMinutes: number;
  dailyOrderLimit: number | null;
  ratingAverage: number | string;
  ratingCount: number;
  totalOrders: number;
  commissionRatePercent: number | string | null;
  hasGovtId?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface SellerDishRecord {
  id: string;
  name: string;
  description: string | null;
  category: string;
  foodType: string;
  price: number;
  compareAtPrice: number | null;
  imageUrl: string;
  ingredients: string[];
  tags: string[];
  calories: number | null;
  spiceLevel: number | null;
  prepTimeMinutes: number;
  dailyLimit: number | null;
  availablePortions: number;
  status: string;
  rejectionReason?: string | null;
  isActive: boolean;
  ratingAverage: number;
  ratingCount: number;
  createdAt?: string;
  updatedAt?: string;
}
