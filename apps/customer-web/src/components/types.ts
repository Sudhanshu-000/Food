export interface NearbySellerCard {
  id: string;
  kitchenName: string;
  ownerDisplayName: string;
  bio: string | null;
  profilePhotoUrl: string | null;
  areaName: string;
  city: string;
  ratingAverage: number;
  ratingCount: number;
  prepTimeMinutes: number;
  kitchenStatus: 'ONLINE' | 'OFFLINE';
  distanceMeters: number;
  distanceLabel: string;
}

export interface AddressRecord {
  id: string;
  label: 'HOME' | 'WORK' | 'OTHER';
  contactName: string;
  contactPhone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  areaName: string;
  city: string;
  state: string;
  pincode: string;
  latitude: number;
  longitude: number;
  instructions: string | null;
  isDefault: boolean;
}
