import { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { postAuthRoute } from '@/lib/navigation';
import { Alert, Button, Card, Screen, Subtitle, Title, colors } from '@/lib/ui';

export default function CompleteKycScreen() {
  const router = useRouter();
  const { user, me, refreshMe, logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<string | null>(null);

  const isSeller = user?.role === 'SELLER';

  const check = async () => {
    setBusy(true);
    setInfo(null);
    try {
      const profile = await refreshMe();
      if (profile?.nextStep !== 'COMPLETE_SELLER_PROFILE' && profile?.nextStep !== 'COMPLETE_DELIVERY_PROFILE') {
        router.replace(postAuthRoute(profile?.nextStep ?? 'DONE'));
      } else {
        setInfo('Your KYC is still pending. Complete it on the web dashboard, then check again.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, backgroundColor: colors.orangeSoft }}>
      <Screen>
        <Card>
          <Title>{isSeller ? 'Complete your kitchen KYC' : 'Complete your rider KYC'}</Title>
          <Subtitle>
            {isSeller
              ? 'Your home kitchen profile, live camera photos and FSSAI details must be submitted for admin approval before you can receive orders.'
              : 'Your rider profile, live camera photos and driving licence details must be submitted for admin approval before you can accept deliveries.'}
          </Subtitle>
          {info ? <Alert tone="info">{info}</Alert> : null}
          <Text style={{ color: colors.stone700, fontSize: 13, lineHeight: 20, marginBottom: 12 }}>
            Live-camera KYC capture is being added to the mobile app. Until then, please finish KYC
            on the web app using the same account:
            {'\n\n'}
            {isSeller ? 'Seller web app: http://localhost:3001' : 'Delivery web app: http://localhost:3003'}
            {'\n\n'}
            Current account status: {me?.user.status ?? user?.status ?? 'UNKNOWN'}
          </Text>
          <Button title="Check approval status" onPress={() => void check()} loading={busy} />
          <Button title="Logout" variant="outline" onPress={() => void logout().then(() => router.replace('/login'))} />
        </Card>
      </Screen>
    </ScrollView>
  );
}
