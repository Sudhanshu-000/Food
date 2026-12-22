import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { postAuthRoute } from '@/lib/navigation';
import { Alert, Button, Card, Field, Row, Screen, Subtitle, Title, colors } from '@/lib/ui';

const DIETARY = ['VEG', 'NON_VEG', 'JAIN', 'VEGAN'] as const;
const GENDERS = ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'] as const;

export default function CustomerProfileScreen() {
  const router = useRouter();
  const { user, refreshMe } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [dietaryPreference, setDietaryPreference] =
    useState<(typeof DIETARY)[number]>('VEG');
  const [gender, setGender] = useState<(typeof GENDERS)[number] | null>(null);
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    if (name.trim().length < 2) {
      setError('Enter your full name.');
      return;
    }
    if (dateOfBirth.trim() && !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth.trim())) {
      setError('Date of birth must use YYYY-MM-DD format.');
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        dietaryPreference,
        preferredLanguage: 'en',
      };
      if (gender) payload.gender = gender;
      if (dateOfBirth.trim()) payload.dateOfBirth = dateOfBirth.trim();
      await api.put('/auth/customer/profile', payload);
      const profile = await refreshMe();
      router.replace(postAuthRoute(profile?.nextStep ?? 'DONE'));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, backgroundColor: colors.orangeSoft }}>
      <Screen>
        <Card>
          <Title>Complete your profile</Title>
          <Subtitle>
            Tell us a little about you so kitchens can suggest suitable home-cooked meals.
          </Subtitle>
          {error ? <Alert>{error}</Alert> : null}
          <Field label="Full name" value={name} onChangeText={setName} placeholder="Your name" />
          <Text style={{ fontWeight: '700', fontSize: 12, color: colors.stone700, marginBottom: 6 }}>
            DIETARY PREFERENCE
          </Text>
          <Row>
            {DIETARY.map((item) => {
              const active = dietaryPreference === item;
              return (
                <Pressable
                  key={item}
                  onPress={() => setDietaryPreference(item)}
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
                  <Text style={{ color: active ? colors.white : colors.stone700, fontSize: 12, fontWeight: '700' }}>
                    {item.replace('_', ' ')}
                  </Text>
                </Pressable>
              );
            })}
          </Row>
          <Text style={{ fontWeight: '700', fontSize: 12, color: colors.stone700, marginBottom: 6 }}>
            GENDER (OPTIONAL)
          </Text>
          <Row>
            {GENDERS.map((item) => {
              const active = gender === item;
              return (
                <Pressable
                  key={item}
                  onPress={() => setGender(active ? null : item)}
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
                  <Text style={{ color: active ? colors.white : colors.stone700, fontSize: 12, fontWeight: '700' }}>
                    {item.replace(/_/g, ' ')}
                  </Text>
                </Pressable>
              );
            })}
          </Row>
          <Field
            label="Date of birth (optional)"
            value={dateOfBirth}
            onChangeText={setDateOfBirth}
            placeholder="YYYY-MM-DD"
          />
          <Button title="Save & continue" onPress={() => void submit()} loading={busy} />
        </Card>
      </Screen>
    </ScrollView>
  );
}
