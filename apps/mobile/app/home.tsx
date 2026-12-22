import { useEffect } from 'react';
import { ScrollView, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { postAuthRoute } from '@/lib/navigation';
import { Button, Card, Screen, Subtitle, Title, colors } from '@/lib/ui';
import { CustomerHome } from '@/screens/CustomerHome';
import { SellerHome } from '@/screens/SellerHome';
import { DeliveryHome } from '@/screens/DeliveryHome';

export default function HomeScreen() {
  const router = useRouter();
  const { ready, user, nextStep, logout } = useAuth();

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    if (
      nextStep === 'VERIFY_MOBILE' ||
      nextStep === 'VERIFY_EMAIL' ||
      nextStep === 'ACCEPT_TERMS' ||
      nextStep === 'COMPLETE_CUSTOMER_PROFILE' ||
      nextStep === 'COMPLETE_SELLER_PROFILE' ||
      nextStep === 'COMPLETE_DELIVERY_PROFILE'
    ) {
      router.replace(postAuthRoute(nextStep));
    }
  }, [ready, user, nextStep, router]);

  if (!user) return null;

  if (user.role === 'CUSTOMER') return <CustomerHome />;
  if (user.role === 'SELLER') return <SellerHome />;
  if (user.role === 'DELIVERY_PARTNER') return <DeliveryHome />;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, backgroundColor: colors.orangeSoft }}>
      <Screen>
        <Card>
          <Title>Admin dashboard</Title>
          <Subtitle>
            Use the admin web dashboard for full platform operations:
            {'\n'}http://localhost:3002
          </Subtitle>
          <Text style={{ color: colors.stone700, fontSize: 13 }}>
            Signed in as {user.name} ({user.role}).
          </Text>
          <Button
            title="Logout"
            variant="outline"
            onPress={() => void logout().then(() => router.replace('/login'))}
          />
        </Card>
      </Screen>
    </ScrollView>
  );
}
