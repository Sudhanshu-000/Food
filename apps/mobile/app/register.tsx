import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { postAuthRoute } from '@/lib/navigation';
import { Alert, Button, Card, Field, Row, Screen, Subtitle, Title, colors } from '@/lib/ui';

type RegistrableRole = 'CUSTOMER' | 'SELLER' | 'DELIVERY_PARTNER';

const ROLES: Array<{ id: RegistrableRole; label: string }> = [
  { id: 'CUSTOMER', label: 'Customer' },
  { id: 'SELLER', label: 'Home chef' },
  { id: 'DELIVERY_PARTNER', label: 'Delivery partner' },
];

export default function RegisterScreen() {
  const router = useRouter();
  const { register, loading } = useAuth();
  const [role, setRole] = useState<RegistrableRole>('CUSTOMER');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async () => {
    setError(null);
    if (!/^[6-9]\d{9}$/.test(phone.trim())) {
      setError('Enter a valid 10-digit Indian mobile number starting 6-9.');
      return;
    }
    if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (!(password.length >= 8 && /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password))) {
      setError('Password must include 8+ characters, uppercase, lowercase, number and special character.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Password and confirm password do not match.');
      return;
    }
    try {
      const response = await register({
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim(),
        password,
        role,
      });
      const step = response.nextStep ?? 'VERIFY_MOBILE';
      const identifier = step === 'VERIFY_EMAIL' ? email.trim() : phone.trim();
      router.replace({ pathname: '/verify', params: { step, identifier } });
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={{ padding: 16, backgroundColor: colors.orangeSoft }}>
        <Screen>
          <Card>
            <Title>Create your account</Title>
            <Subtitle>
              Choose your role. Every role verifies both email and mobile with OTP before continuing.
            </Subtitle>
            {error ? <Alert>{error}</Alert> : null}
            <Row>
              {ROLES.map((item) => {
                const active = role === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => setRole(item.id)}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 7,
                      borderRadius: 999,
                      borderWidth: 1,
                      borderColor: active ? colors.orange : colors.stone200,
                      backgroundColor: active ? colors.orange : colors.white,
                      marginBottom: 8,
                    }}
                  >
                    <Text style={{ color: active ? colors.white : colors.stone700, fontWeight: '700', fontSize: 12 }}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </Row>
            <Field label="Full name" value={name} onChangeText={setName} placeholder="Sunita Sharma" />
            <Field
              label="Email address"
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              keyboardType="email-address"
            />
            <Field
              label="Mobile number"
              value={phone}
              onChangeText={(value) => setPhone(value.replace(/\D/g, '').slice(0, 10))}
              placeholder="9876543210"
              keyboardType="phone-pad"
              maxLength={10}
            />
            <Field
              label="Password"
              value={password}
              onChangeText={setPassword}
              placeholder="Create a strong password"
              secureTextEntry
            />
            <Field
              label="Confirm password"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Re-enter password"
              secureTextEntry
            />
            <Button title="Create account" onPress={() => void onSubmit()} loading={loading} />
            <Text style={{ marginTop: 14, color: colors.stone700, fontSize: 14 }}>
              Already registered?{' '}
              <Link href="/login" style={{ color: colors.orange, fontWeight: '700' }}>
                Login
              </Link>
            </Text>
          </Card>
        </Screen>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
