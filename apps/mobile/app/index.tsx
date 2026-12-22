import { useEffect } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/lib/auth';
import { postAuthRoute } from '@/lib/navigation';
import { colors } from '@/lib/ui';

export default function IndexScreen() {
  const router = useRouter();
  const { ready, user, nextStep } = useAuth();

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      router.replace('/login');
      return;
    }
    router.replace(postAuthRoute(nextStep));
  }, [ready, user, nextStep, router]);

  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.orangeSoft,
      }}
    >
      <Text style={{ fontSize: 28, fontWeight: '800', color: colors.orange, marginBottom: 12 }}>
        Ghar Ka Khana
      </Text>
      <ActivityIndicator color={colors.orange} />
      <Text style={{ color: colors.stone700, marginTop: 10 }}>Loading your account...</Text>
    </View>
  );
}
