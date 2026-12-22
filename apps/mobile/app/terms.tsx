import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { postAuthRoute } from '@/lib/navigation';
import { Alert, Button, Card, Screen, Subtitle, Title, colors } from '@/lib/ui';

interface LegalTermsResponse {
  audience: string;
  title: string;
  version: number;
  summary?: string | null;
  content: string;
  accepted: boolean;
  needsAcceptance: boolean;
}

export default function TermsScreen() {
  const router = useRouter();
  const { user, refreshMe } = useAuth();
  const [doc, setDoc] = useState<LegalTermsResponse | null>(null);
  const [checked, setChecked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const audience =
    user?.role === 'SELLER'
      ? 'SELLER'
      : user?.role === 'DELIVERY_PARTNER'
        ? 'DELIVERY_PARTNER'
        : 'CUSTOMER';

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.get<LegalTermsResponse>(`/legal/terms/${audience}`);
      setDoc(result);
      setChecked(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [audience]);

  useEffect(() => {
    void load();
  }, [load]);

  const accept = async () => {
    if (!doc) return;
    setBusy(true);
    setError(null);
    try {
      await api.post('/legal/terms/accept', { audience, version: doc.version });
      const profile = await refreshMe();
      router.replace(postAuthRoute(profile?.nextStep ?? 'DONE'));
    } catch (err) {
      setError(errorMessage(err));
      void load();
    } finally {
      setBusy(false);
    }
  };

  if (loading && !doc) {
    return (
      <Screen>
        <Card>
          <Subtitle>Loading Terms &amp; Conditions...</Subtitle>
        </Card>
      </Screen>
    );
  }

  if (!doc) {
    return (
      <Screen>
        <Card>
          <Alert>{error ?? 'Could not load Terms & Conditions.'}</Alert>
          <Button title="Try again" variant="outline" onPress={() => void load()} />
        </Card>
      </Screen>
    );
  }

  const alreadyAccepted = doc.accepted && !doc.needsAcceptance;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, backgroundColor: colors.orangeSoft }}>
      <Screen>
        <Card>
          <Title>{doc.title}</Title>
          <View
            style={{
              alignSelf: 'flex-start',
              backgroundColor: '#ffedd5',
              borderRadius: 999,
              paddingHorizontal: 8,
              paddingVertical: 3,
              marginBottom: 8,
            }}
          >
            <Text style={{ color: '#9a3412', fontSize: 11, fontWeight: '700' }}>v{doc.version}</Text>
          </View>
          {doc.summary ? <Subtitle>{doc.summary}</Subtitle> : null}
          {error ? <Alert>{error}</Alert> : null}
          <View style={{ maxHeight: 360, marginBottom: 12 }}>
            <ScrollView nestedScrollEnabled>
              <Text style={{ color: colors.stone700, fontSize: 13, lineHeight: 20 }}>
                {doc.content}
              </Text>
            </ScrollView>
          </View>
        </Card>
        <Card>
          {alreadyAccepted ? (
            <Alert tone="info">
              You have accepted {doc.title} (v{doc.version}).
            </Alert>
          ) : (
            <Pressable
              onPress={() => setChecked((value) => !value)}
              style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 12 }}
            >
              <View
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: 4,
                  borderWidth: 2,
                  borderColor: checked ? colors.orange : colors.stone200,
                  backgroundColor: checked ? colors.orange : colors.white,
                  marginTop: 1,
                }}
              />
              <Text style={{ flex: 1, color: colors.stone700, fontSize: 13, lineHeight: 19 }}>
                I have read the full {doc.title} (version {doc.version}) and I agree to these Terms
                &amp; Conditions.
              </Text>
            </Pressable>
          )}
          <Button
            title={alreadyAccepted ? 'Continue' : 'Accept & continue'}
            onPress={() => {
              if (alreadyAccepted) {
                void refreshMe().then((profile) => {
                  router.replace(postAuthRoute(profile?.nextStep ?? 'DONE'));
                });
              } else {
                void accept();
              }
            }}
            loading={busy}
            disabled={!alreadyAccepted && !checked}
          />
        </Card>
      </Screen>
    </ScrollView>
  );
}
