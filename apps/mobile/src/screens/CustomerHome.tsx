import { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Alert, Badge, Button, Card, Row, Screen, Subtitle, Title, colors } from '@/lib/ui';

interface NearbySeller {
  id: string;
  kitchenName: string;
  ownerDisplayName: string;
  bio: string | null;
  areaName: string;
  city: string;
  ratingAverage: number | string;
  ratingCount: number;
  prepTimeMinutes: number;
  kitchenStatus: 'ONLINE' | 'OFFLINE';
  distanceMeters: number;
  distanceLabel: string;
}

interface CustomerOrder {
  id: string;
  orderNumber: string;
  status: string;
  pricing?: { totalPayable?: number; total?: number };
  items?: Array<{ name: string; quantity: number }>;
  timestamps?: { createdAt?: string };
}

function money(value: number | string | undefined | null): string {
  const amount = Number(value ?? 0);
  return `₹${amount.toFixed(2)}`;
}

export function CustomerHome() {
  const router = useRouter();
  const { user, me, logout } = useAuth();
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [sellers, setSellers] = useState<NearbySeller[]>([]);
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    try {
      const response = await api.get<{ items: CustomerOrder[] }>('/orders?page=1&limit=20');
      setOrders(response.items ?? []);
    } catch {
      setOrders([]);
    }
  }, []);

  const locateAndLoad = useCallback(async () => {
    setLoading(true);
    setError(null);
    setLocationError(null);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        setLocationError(
          'Location permission is required to find home kitchens within 2 KM. Please allow location access in settings.',
        );
        return;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const next = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
      };
      setCoords(next);
      const nearby = await api.get<NearbySeller[]>(
        `/location/sellers/nearby?latitude=${next.latitude}&longitude=${next.longitude}&limit=30`,
      );
      setSellers(nearby ?? []);
    } catch (err) {
      setLocationError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void locateAndLoad();
    void loadOrders();
  }, [locateAndLoad, loadOrders]);

  const refresh = async () => {
    await Promise.all([locateAndLoad(), loadOrders()]);
  };

  const customerProfile = me?.profiles.customer as { dietaryPreference?: string } | null;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, backgroundColor: colors.orangeSoft }}>
      <Screen>
        <Card>
          <Text style={{ fontSize: 22, fontWeight: '800', color: colors.orange }}>Ghar Ka Khana</Text>
          <Title>Hello, {user?.name ?? 'Customer'}</Title>
          <Subtitle>
            {customerProfile?.dietaryPreference
              ? `Dietary preference: ${customerProfile.dietaryPreference}`
              : 'Home-cooked meals from kitchens within 2 KM'}
          </Subtitle>
          <Row>
            <Badge tone="green">Wallet {money(me?.wallet?.balance)}</Badge>
            {coords ? <Badge tone="amber">{coords.latitude.toFixed(3)}, {coords.longitude.toFixed(3)}</Badge> : null}
          </Row>
          <Row>
            <Button title="Refresh" onPress={() => void refresh()} loading={loading} />
            <Button
              title="Logout"
              variant="outline"
              onPress={() => void logout().then(() => router.replace('/login'))}
            />
          </Row>
        </Card>

        {locationError ? (
          <Alert>
            {locationError}
          </Alert>
        ) : null}
        {error ? <Alert>{error}</Alert> : null}

        <Title>Home kitchens within 2 KM</Title>
        {loading ? (
          <Card>
            <Subtitle>Finding kitchens near you...</Subtitle>
          </Card>
        ) : sellers.length === 0 ? (
          <Card>
            <Text style={{ color: colors.stone700, fontSize: 14 }}>
              No approved kitchen is ONLINE within 2 KM right now. Ask a home chef to switch their
              kitchen ONLINE and refresh.
            </Text>
          </Card>
        ) : (
          sellers.map((seller) => (
            <Card key={seller.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ fontSize: 16, fontWeight: '800', color: colors.stone900, flex: 1 }}>
                  {seller.kitchenName}
                </Text>
                <Badge tone={seller.kitchenStatus === 'ONLINE' ? 'green' : 'neutral'}>
                  {seller.kitchenStatus}
                </Badge>
              </View>
              <Text style={{ color: colors.stone700, fontSize: 13, marginTop: 4 }}>
                {seller.ownerDisplayName} · {seller.areaName}, {seller.city}
              </Text>
              {seller.bio ? (
                <Text style={{ color: colors.stone700, fontSize: 13, marginTop: 4 }}>{seller.bio}</Text>
              ) : null}
              <Row>
                <Badge tone="amber">{seller.distanceLabel}</Badge>
                <Badge>
                  {Number(seller.ratingAverage ?? 0).toFixed(1)} ★ ({seller.ratingCount})
                </Badge>
                <Badge>{seller.prepTimeMinutes} min prep</Badge>
              </Row>
            </Card>
          ))
        )}

        <Title>Recent orders</Title>
        {orders.length === 0 ? (
          <Card>
            <Text style={{ color: colors.stone700, fontSize: 14 }}>No orders yet.</Text>
          </Card>
        ) : (
          orders.map((order) => (
            <Card key={order.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ fontWeight: '800', color: colors.stone900 }}>#{order.orderNumber}</Text>
                <Badge tone="amber">{order.status.replace(/_/g, ' ')}</Badge>
              </View>
              <Text style={{ color: colors.stone700, fontSize: 13, marginTop: 4 }}>
                {order.items?.map((item) => `${item.quantity}x ${item.name}`).join(', ') ?? 'Order items'}
              </Text>
              <Text style={{ color: colors.stone700, fontSize: 13, marginTop: 4 }}>
                Total: {money(order.pricing?.totalPayable ?? order.pricing?.total)}
              </Text>
            </Card>
          ))
        )}
      </Screen>
    </ScrollView>
  );
}
