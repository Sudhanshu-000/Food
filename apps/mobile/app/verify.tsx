import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { postAuthRoute } from '@/lib/navigation';
import { Alert, Button, Card, Field, Screen, Subtitle, Title, colors } from '@/lib/ui';

type Channel = 'MOBILE' | 'EMAIL';

export default function VerifyScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ step?: string; identifier?: string }>();
  const { verifyOtp, sendOtp, loading, me } = useAuth();
  const [step, setStep] = useState<'VERIFY_MOBILE' | 'VERIFY_EMAIL'>(
    params.step === 'VERIFY_EMAIL' ? 'VERIFY_EMAIL' : 'VERIFY_MOBILE',
  );
  const [identifier, setIdentifier] = useState(
    params.identifier ?? (params.step === 'VERIFY_EMAIL' ? me?.user.email ?? '' : me?.user.phone ?? ''),
  );
  const [otp, setOtp] = useState('');
  const [info, setInfo] = useState<string | null>(null);
  const [devOtp, setDevOtp] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const channel: Channel = step === 'VERIFY_MOBILE' ? 'MOBILE' : 'EMAIL';

  useEffect(() => {
    if (!identifier && me?.user) {
      setIdentifier(channel === 'MOBILE' ? me.user.phone : me.user.email);
    }
  }, [identifier, me, channel]);

  const dispatch = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const result = await sendOtp({ channel, identifier: identifier.trim(), purpose: 'REGISTRATION' });
      setInfo(
        result.requiresFirebase
          ? result.message ?? 'Complete mobile verification with Firebase Phone Auth.'
          : `A 6-digit OTP was sent to ${result.identifierMasked ?? identifier.trim()}.`,
      );
      if (result.devOtp) setDevOtp(result.devOtp);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    setError(null);
    if (!/^\d{6}$/.test(otp.trim())) {
      setError('Enter the 6-digit OTP.');
      return;
    }
    setBusy(true);
    try {
      const result = await verifyOtp({
        channel,
        identifier: identifier.trim(),
        otp: otp.trim(),
        purpose: 'REGISTRATION',
      });
      if (result.nextStep === 'VERIFY_MOBILE' || result.nextStep === 'VERIFY_EMAIL') {
        const nextStep = result.nextStep;
        const nextIdentifier = nextStep === 'VERIFY_EMAIL' ? result.user.email : result.user.phone;
        setStep(nextStep);
        setIdentifier(nextIdentifier);
        setOtp('');
        setInfo(null);
        setDevOtp(null);
        return;
      }
      router.replace(postAuthRoute(result.nextStep));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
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
            <Title>{step === 'VERIFY_MOBILE' ? 'Verify your mobile' : 'Verify your email'}</Title>
            <Subtitle>
              Enter the 6-digit OTP sent to{' '}
              <Text style={{ fontWeight: '700', color: colors.stone900 }}>
                {identifier || 'your registered contact'}
              </Text>
              . Both mobile and email verification are required.
            </Subtitle>
            {error ? <Alert>{error}</Alert> : null}
            {info ? <Alert tone="info">{info}</Alert> : null}
            {devOtp ? <Alert tone="info">Development OTP: {devOtp}</Alert> : null}
            <Field
              label={step === 'VERIFY_MOBILE' ? 'Mobile number' : 'Email address'}
              value={identifier}
              onChangeText={setIdentifier}
              editable={!params.identifier}
              placeholder={channel === 'MOBILE' ? '9876543210' : 'you@example.com'}
            />
            <Field
              label="6-digit OTP"
              value={otp}
              onChangeText={(value) => setOtp(value.replace(/\D/g, '').slice(0, 6))}
              placeholder="••••••"
              keyboardType="number-pad"
              maxLength={6}
            />
            <Button title="Verify & continue" onPress={() => void submit()} loading={loading || busy} />
            <Button
              title="Send OTP"
              variant="outline"
              onPress={() => void dispatch()}
              loading={busy}
            />
            <Text
              onPress={() => router.replace('/login')}
              style={{ marginTop: 16, color: colors.orange, fontWeight: '700', textAlign: 'center' }}
            >
              Back to login
            </Text>
          </Card>
        </Screen>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
