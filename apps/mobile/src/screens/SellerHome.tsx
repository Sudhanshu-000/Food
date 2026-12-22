import { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Alert, Badge, Button, Card, Row, Screen, Subtitle, Title, colors } from '@/lib/ui';

interface SellerOrder {
  id: string;
  orderNumber: string;
  status: string;
  type?: string;
  customer?: { name?: string | null; areaName?: string; city?: string };
  items?: Array<{ name: string; quantity: number }>;
  pricing?: { totalPayable?: number; total?: number };
}

interface SellerProfile {
  id: string;
  kitchenName: string;
  kitchenStatus: 'ONLINE' | 'OFFLINE';
  approvalStatus: string;
  rejectionReason?: string | null;
  areaName?: string;
  city?: string;
}

export function SellerHome() {
  const router = useRouter();
  const { user, me, refreshMe, logout } = useAuth();
  const profile = me?.profiles.seller as SellerProfile | null;
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const response = await api.get<{ items: SellerOrder[] }>('/sellers/me/orders?page=1&limit=30');
      setOrders(response.items ?? []);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 20000);
    return () => clearInterval(timer);
  }, [load]);

  const toggleKitchen = async () => {
    if (!profile) return;
    const next = profile.kitchenStatus === 'ONLINE' ? 'OFFLINE' : 'ONLINE';
    setStatusBusy(true);
    setError(null);
    setInfo(null);
    try {
      await api.patch('/sellers/me/kitchen-status', { kitchenStatus: next });
      await refreshMe();
      setInfo(
        next === 'ONLINE'
          ? 'Your kitchen is ONLINE. Customers within 2 KM can now see your approved dishes.'
          : 'Your kitchen is OFFLINE. Customers cannot see your kitchen until you go ONLINE again.',
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setStatusBusy(false);
    }
  };

  const decide = async (orderId: string, action: 'ACCEPT' | 'REJECT') => {
    setBusyId(orderId);
    setError(null);
    setInfo(null);
    try {
      await api.post(`/sellers/me/orders/${orderId}/decision`, {
        action,
        ...(action === 'ACCEPT'
          ? { estimatedPrepMinutes: profile ? 30 : 30 }
          : { reason: 'Kitchen is currently unavailable' }),
      });
      setInfo(action === 'ACCEPT' ? 'Order accepted. Start preparing the food.' : 'Order rejected.');
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const moveStatus = async (orderId: string, status: string) => {
    setBusyId(orderId);
    setError(null);
    setInfo(null);
    try {
      await api.post(`/sellers/me/orders/${orderId}/status`, { status });
      setInfo(
        status === 'PREPARING'
          ? 'Order moved to PREPARING.'
          : 'Order marked READY FOR PICKUP. A rider can now pick it up.',
      );
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const approved = profile?.approvalStatus === 'APPROVED';

  return (
    <ScrollView contentContainerStyle={{ padding: 16, backgroundColor: colors.orangeSoft }}>
      <Screen>
        <Card>
          <Text style={{ fontSize: 22, fontWeight: '800', color: colors.orange }}>Seller console</Text>
          <Title>{profile?.kitchenName ?? user?.name ?? 'Home chef'}</Title>
          <Subtitle>
            {profile ? `${profile.areaName ?? ''} ${profile.city ?? ''}`.trim() : 'Kitchen profile not created yet'}
          </Subtitle>
          <Row>
            <Badge tone={approved ? 'green' : 'amber'}>{profile?.approvalStatus ?? 'NO PROFILE'}</Badge>
            {profile ? (
              <Badge tone={profile.kitchenStatus === 'ONLINE' ? 'green' : 'neutral'}>
                Kitchen {profile.kitchenStatus}
              </Badge>
            ) : null}
          </Row>
          {profile?.rejectionReason ? (
            <Alert>Admin note: {profile.rejectionReason}</Alert>
          ) : null}
          {info ? <Alert tone="info">{info}</Alert> : null}
          {error ? <Alert>{error}</Alert> : null}
          <Row>
            {profile ? (
              <Button
                title={profile.kitchenStatus === 'ONLINE' ? 'Go OFFLINE' : 'Go ONLINE'}
                variant={profile.kitchenStatus === 'ONLINE' ? 'outline' : 'primary'}
                onPress={() => void toggleKitchen()}
                loading={statusBusy}
                disabled={!approved}
              />
            ) : null}
            <Button title="Refresh" variant="outline" onPress={() => void load()} />
            <Button
              title="Logout"
              variant="outline"
              onPress={() => void logout().then(() => router.replace('/login'))}
            />
          </Row>
        </Card>

        <Title>Orders</Title>
        {loading ? (
          <Card>
            <Subtitle>Loading orders...</Subtitle>
          </Card>
        ) : orders.length === 0 ? (
          <Card>
            <Text style={{ color: colors.stone700, fontSize: 14 }}>No orders yet.</Text>
          </Card>
        ) : (
          orders.map((order) => {
            const busy = busyId === order.id;
            return (
              <Card key={order.id}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ fontWeight: '800', color: colors.stone900 }}>#{order.orderNumber}</Text>
                  <Badge tone="amber">{order.status.replace(/_/g, ' ')}</Badge>
                </View>
                <Text style={{ color: colors.stone700, fontSize: 13, marginTop: 4 }}>
                  {order.customer?.name ?? 'Customer'} · {order.customer?.areaName ?? ''},{' '}
                  {order.customer?.city ?? ''}
                </Text>
                <Text style={{ color: colors.stone700, fontSize: 13, marginTop: 4 }}>
                  {order.items?.map((item) => `${item.quantity}x ${item.name}`).join(', ') ?? 'Order items'}
                </Text>
                {order.status === 'PENDING_SELLER_APPROVAL' ? (
                  <Row>
                    <Button
                      title="Accept"
                      onPress={() => void decide(order.id, 'ACCEPT')}
                      loading={busy}
                    />
                    <Button
                      title="Reject"
                      variant="danger"
                      onPress={() => void decide(order.id, 'REJECT')}
                      loading={busy}
                    />
                  </Row>
                ) : null}
                {order.status === 'CONFIRMED' ? (
                  <Button
                    title="Start preparing"
                    onPress={() => void moveStatus(order.id, 'PREPARING')}
                    loading={busy}
                  />
                ) : null}
                {order.status === 'PREPARING' ? (
                  <Button
                    title="Mark ready for pickup"
                    onPress={() => void moveStatus(order.id, 'READY_FOR_PICKUP')}
                    loading={busy}
                  />
                ) : null}
              </Card>
            );
          })
        )}
      </Screen>
    </ScrollView>
  );
}
