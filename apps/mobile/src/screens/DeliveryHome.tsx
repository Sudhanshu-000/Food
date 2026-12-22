import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, ScrollView, Text, TextInput, View } from 'react-native';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Alert, Badge, Button, Card, Field, Row, Screen, Subtitle, Title, colors } from '@/lib/ui';

interface DeliverySummary {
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

interface AvailableOrder {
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
}

interface DeliveryAddress {
  contactName: string;
  contactPhone: string;
  addressLine1: string;
  addressLine2: string | null;
  landmark: string | null;
  areaName: string;
  city: string;
  pincode: string;
  navigationUrl: string;
  instructions?: string | null;
}

interface ActiveOrder {
  id: string;
  orderNumber: string;
  status: string;
  pickup: DeliveryAddress;
  drop: DeliveryAddress;
  itemCount: number;
  amountToCollect: number;
  paymentMethod: string;
  riderEarning: number;
  distanceKm: number | null;
}

function money(value: number | string | undefined | null): string {
  return `₹${Number(value ?? 0).toFixed(2)}`;
}

export function DeliveryHome() {
  const router = useRouter();
  const { user, me, refreshMe, logout } = useAuth();
  const [summary, setSummary] = useState<DeliverySummary | null>(null);
  const [available, setAvailable] = useState<AvailableOrder[]>([]);
  const [active, setActive] = useState<ActiveOrder[]>([]);
  const [tab, setTab] = useState<'available' | 'active'>('active');
  const [otpByOrder, setOtpByOrder] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const isOnline = summary?.isOnline ?? false;
  const pingTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const pingLocation = useCallback(async () => {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        setError('Location permission is required to share rider location while online.');
        return false;
      }
      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      await api.post('/location/rider/ping', {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        ...(position.coords.accuracy && position.coords.accuracy <= 500
          ? { accuracyMeters: Math.max(position.coords.accuracy, 1) }
          : {}),
      });
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    }
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [summaryRes, availableRes, activeRes] = await Promise.all([
        api.get<DeliverySummary>('/delivery/summary'),
        api.get<{ items: AvailableOrder[] }>('/delivery/orders/available?page=1&limit=30'),
        api.get<{ items: ActiveOrder[] }>('/delivery/orders/active?page=1&limit=30'),
      ]);
      setSummary(summaryRes);
      setAvailable(availableRes.items ?? []);
      setActive(activeRes.items ?? []);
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

  useEffect(() => {
    if (pingTimer.current) {
      clearInterval(pingTimer.current);
      pingTimer.current = null;
    }
    if (!isOnline) return;
    void pingLocation();
    pingTimer.current = setInterval(() => void pingLocation(), 25000);
    return () => {
      if (pingTimer.current) {
        clearInterval(pingTimer.current);
        pingTimer.current = null;
      }
    };
  }, [isOnline, pingLocation]);

  const toggleOnline = async () => {
    setStatusBusy(true);
    setError(null);
    setInfo(null);
    try {
      const next = !isOnline;
      await api.patch('/delivery/status', { isOnline: next });
      if (next) await pingLocation();
      await Promise.all([load(), refreshMe()]);
      setInfo(
        next
          ? 'You are ONLINE. Keep the app open so your location is shared and nearby orders appear.'
          : 'You are OFFLINE. You will not receive new delivery orders.',
      );
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setStatusBusy(false);
    }
  };

  const acceptOrder = async (orderId: string) => {
    setBusyId(`${orderId}:accept`);
    setError(null);
    setInfo(null);
    try {
      await api.post(`/delivery/orders/${orderId}/accept`);
      setInfo('Order accepted. Go to the kitchen and pick up the food.');
      setTab('active');
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const updateStatus = async (orderId: string, status: string, deliveryOtp?: string) => {
    setBusyId(`${orderId}:${status}`);
    setError(null);
    setInfo(null);
    try {
      await api.post(`/delivery/orders/${orderId}/status`, {
        status,
        ...(deliveryOtp ? { deliveryOtp } : {}),
      });
      if (status === 'DELIVERED') {
        setOtpByOrder((current) => {
          const next = { ...current };
          delete next[orderId];
          return next;
        });
      }
      setInfo(
        status === 'PICKED_UP'
          ? 'Marked PICKED UP. Navigate to the customer.'
          : status === 'OUT_FOR_DELIVERY'
            ? 'Marked OUT FOR DELIVERY.'
            : 'Delivery completed. Earnings recorded.',
      );
      await Promise.all([load(), refreshMe()]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const profile = me?.profiles.delivery as { approvalStatus?: string; vehicleNumber?: string | null; isOnline?: boolean } | null;
  const approved = profile?.approvalStatus === 'APPROVED';

  return (
    <ScrollView contentContainerStyle={{ padding: 16, backgroundColor: colors.orangeSoft }}>
      <Screen>
        <Card>
          <Text style={{ fontSize: 22, fontWeight: '800', color: colors.orange }}>Delivery partner</Text>
          <Title>{user?.name ?? 'Rider'}</Title>
          <Subtitle>
            {approved
              ? 'Stay online and keep location sharing enabled to receive nearby orders.'
              : 'Your rider profile must be approved by an admin before you can go online.'}
          </Subtitle>
          <Row>
            <Badge tone={approved ? 'green' : 'amber'}>{profile?.approvalStatus ?? 'NO PROFILE'}</Badge>
            <Badge tone={isOnline ? 'green' : 'neutral'}>{isOnline ? 'ONLINE' : 'OFFLINE'}</Badge>
            {profile?.vehicleNumber ? <Badge>{profile.vehicleNumber}</Badge> : null}
          </Row>
          {summary ? (
            <Row>
              <Badge tone="amber">Today: {money(summary.todayEarnings)}</Badge>
              <Badge>Delivered today: {summary.todayDelivered}</Badge>
              <Badge>Active: {summary.activeOrders}</Badge>
            </Row>
          ) : null}
          {info ? <Alert tone="info">{info}</Alert> : null}
          {error ? <Alert>{error}</Alert> : null}
          <Row>
            <Button
              title={isOnline ? 'Go OFFLINE' : 'Go ONLINE'}
              variant={isOnline ? 'outline' : 'primary'}
              onPress={() => void toggleOnline()}
              loading={statusBusy}
              disabled={!approved}
            />
            <Button title="Refresh" variant="outline" onPress={() => void load()} />
            <Button
              title="Logout"
              variant="outline"
              onPress={() => void logout().then(() => router.replace('/login'))}
            />
          </Row>
        </Card>

        <Row>
          <Button
            title={`Available (${available.length})`}
            variant={tab === 'available' ? 'primary' : 'outline'}
            onPress={() => setTab('available')}
          />
          <Button
            title={`Active (${active.length})`}
            variant={tab === 'active' ? 'primary' : 'outline'}
            onPress={() => setTab('active')}
          />
        </Row>

        {loading ? (
          <Card>
            <Subtitle>Loading deliveries...</Subtitle>
          </Card>
        ) : tab === 'available' ? (
          available.length === 0 ? (
            <Card>
              <Text style={{ color: colors.stone700, fontSize: 14 }}>
                No nearby orders right now. Available orders appear only when you are ONLINE and
                your location has been shared.
              </Text>
            </Card>
          ) : (
            available.map((order) => {
              const busy = busyId === `${order.id}:accept`;
              return (
                <Card key={order.id}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                    <Text style={{ fontWeight: '800', color: colors.stone900 }}>#{order.orderNumber}</Text>
                    <Badge tone="amber">{order.status.replace(/_/g, ' ')}</Badge>
                  </View>
                  <Text style={{ color: colors.stone700, fontSize: 13, marginTop: 4 }}>
                    Pickup: {order.pickupAreaName}, {order.pickupCity}
                  </Text>
                  <Text style={{ color: colors.stone700, fontSize: 13, marginTop: 2 }}>
                    Drop: {order.dropAreaName}, {order.dropCity}
                  </Text>
                  <Row>
                    <Badge tone="amber">
                      {order.distanceKm === null ? 'Distance not available' : `${order.distanceKm.toFixed(1)} km`}
                    </Badge>
                    <Badge>Earning {money(order.riderEarning)}</Badge>
                    <Badge>Collect {money(order.amountToCollect)}</Badge>
                  </Row>
                  <Button
                    title="Accept delivery"
                    onPress={() => void acceptOrder(order.id)}
                    loading={busy}
                  />
                </Card>
              );
            })
          )
        ) : active.length === 0 ? (
          <Card>
            <Text style={{ color: colors.stone700, fontSize: 14 }}>
              No active deliveries. Accept an order from the Available tab.
            </Text>
          </Card>
        ) : (
          active.map((order) => {
            const otp = otpByOrder[order.id] ?? '';
            const busy = busyId?.startsWith(`${order.id}:`) ?? false;
            return (
              <Card key={order.id}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={{ fontWeight: '800', color: colors.stone900 }}>#{order.orderNumber}</Text>
                  <Badge tone="amber">{order.status.replace(/_/g, ' ')}</Badge>
                </View>
                <View style={{ marginTop: 8 }}>
                  <Text style={{ fontWeight: '700', color: colors.stone900 }}>Pickup (kitchen)</Text>
                  <Text style={{ color: colors.stone700, fontSize: 13 }}>
                    {order.pickup.contactName} · {order.pickup.contactPhone}
                  </Text>
                  <Text style={{ color: colors.stone700, fontSize: 13 }}>
                    {order.pickup.addressLine1}
                    {order.pickup.addressLine2 ? `, ${order.pickup.addressLine2}` : ''},{' '}
                    {order.pickup.areaName}, {order.pickup.city} - {order.pickup.pincode}
                  </Text>
                  <Button
                    title="Open pickup in Google Maps"
                    variant="outline"
                    onPress={() => void Linking.openURL(order.pickup.navigationUrl)}
                  />
                </View>
                <View style={{ marginTop: 10 }}>
                  <Text style={{ fontWeight: '700', color: colors.stone900 }}>Drop (customer)</Text>
                  <Text style={{ color: colors.stone700, fontSize: 13 }}>
                    {order.drop.contactName} · {order.drop.contactPhone}
                  </Text>
                  <Text style={{ color: colors.stone700, fontSize: 13 }}>
                    {order.drop.addressLine1}
                    {order.drop.addressLine2 ? `, ${order.drop.addressLine2}` : ''},{' '}
                    {order.drop.areaName}, {order.drop.city} - {order.drop.pincode}
                  </Text>
                  {order.drop.instructions ? (
                    <Text style={{ color: colors.stone700, fontSize: 13 }}>
                      Instructions: {order.drop.instructions}
                    </Text>
                  ) : null}
                  <Button
                    title="Open drop in Google Maps"
                    variant="outline"
                    onPress={() => void Linking.openURL(order.drop.navigationUrl)}
                  />
                </View>
                <Row>
                  <Badge>Items: {order.itemCount}</Badge>
                  <Badge>Earning {money(order.riderEarning)}</Badge>
                  <Badge tone={order.amountToCollect > 0 ? 'amber' : 'green'}>
                    {order.amountToCollect > 0 ? `Collect ${money(order.amountToCollect)}` : 'Prepaid'}
                  </Badge>
                </Row>
                {order.status === 'RIDER_ASSIGNED' ? (
                  <Button
                    title="Mark picked up"
                    onPress={() => void updateStatus(order.id, 'PICKED_UP')}
                    loading={busy}
                  />
                ) : null}
                {order.status === 'PICKED_UP' ? (
                  <Button
                    title="Mark out for delivery"
                    onPress={() => void updateStatus(order.id, 'OUT_FOR_DELIVERY')}
                    loading={busy}
                  />
                ) : null}
                {order.status === 'OUT_FOR_DELIVERY' ? (
                  <View>
                    <Field
                      label="Customer delivery OTP"
                      value={otp}
                      onChangeText={(value) =>
                        setOtpByOrder((current) => ({
                          ...current,
                          [order.id]: value.replace(/\D/g, '').slice(0, 4),
                        }))
                      }
                      placeholder="4-digit OTP"
                      keyboardType="number-pad"
                      maxLength={4}
                    />
                    <Button
                      title="Mark delivered"
                      onPress={() => void updateStatus(order.id, 'DELIVERED', otp)}
                      loading={busy}
                      disabled={otp.length !== 4}
                    />
                  </View>
                ) : null}
              </Card>
            );
          })
        )}
      </Screen>
    </ScrollView>
  );
}
