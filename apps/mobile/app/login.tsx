import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { ApiError, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { postAuthRoute } from '@/lib/navigation';
import { Alert, Button, Card, Field, Screen, Subtitle, Title, colors } from '@/lib/ui';

export default function LoginScreen() {
  const router = useRouter();
  const { login, loading } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async () => {
    setError(null);
    try {
      const session = await login({ identifier: identifier.trim(), password });
      router.replace(postAuthRoute(session.nextStep, identifier.trim()));
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError) {
        const details = err.details as { nextStep?: string } | undefined;
        if (err.code === 'PHONE_NOT_VERIFIED') {
          router.push({
            pathname: '/verify',
            params: { step: details?.nextStep ?? 'VERIFY_MOBILE', identifier: identifier.trim() },
          });
        } else if (err.code === 'EMAIL_NOT_VERIFIED') {
          router.push({
            pathname: '/verify',
            params: { step: details?.nextStep ?? 'VERIFY_EMAIL', identifier: identifier.trim() },
          });
        }
      }
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={{ padding: 16, backgroundColor: colors.orangeSoft }}>
        <Screen>
          <Text style={{ fontSize: 26, fontWeight: '800', color: colors.orange, marginBottom: 16 }}>
            Ghar Ka Khana
          </Text>
          <Card>
            <Title>Login</Title>
            <Subtitle>
              Sign in with your email or 10-digit mobile number. The same account works on every
              role in the app.
            </Subtitle>
            {error ? <Alert>{error}</Alert> : null}
            <Field
              label="Email or mobile number"
              value={identifier}
              onChangeText={setIdentifier}
              placeholder="you@example.com or 9876543210"
            />
            <Field
              label="Password"
              value={password}
              onChangeText={setPassword}
              placeholder="Your password"
              secureTextEntry
            />
            <Button title="Login" onPress={() => void onSubmit()} loading={loading} />
            <Text style={{ marginTop: 14, color: colors.stone700, fontSize: 14 }}>
              New here?{' '}
              <Link href="/register" style={{ color: colors.orange, fontWeight: '700' }}>
                Create an account
              </Link>
            </Text>
          </Card>
        </Screen>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
