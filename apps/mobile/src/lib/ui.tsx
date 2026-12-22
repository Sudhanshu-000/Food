import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

export const colors = {
  orange: '#ea580c',
  orangeSoft: '#fff7ed',
  stone900: '#1c1917',
  stone700: '#44403c',
  stone500: '#78716c',
  stone200: '#e7e5e4',
  stone100: '#f5f5f4',
  white: '#ffffff',
  green: '#047857',
  red: '#b91c1c',
  amber: '#b45309',
};

export function Screen({ children }: { children: ReactNode }) {
  return <SafeAreaView style={styles.screen}>{children}</SafeAreaView>;
}

export function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function Title({ children }: { children: ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Subtitle({ children }: { children: ReactNode }) {
  return <Text style={styles.subtitle}>{children}</Text>;
}

export function Label({ children }: { children: ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

export function Field(props: TextInputProps & { label: string }) {
  const { label, style, ...rest } = props;
  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <TextInput
        placeholderTextColor={colors.stone500}
        style={[styles.input, style]}
        autoCapitalize="none"
        {...rest}
      />
    </View>
  );
}

export function Button({
  title,
  onPress,
  loading,
  disabled,
  variant = 'primary',
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'primary' | 'outline' | 'danger';
}) {
  const isDisabled = Boolean(disabled || loading);
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={[
        styles.button,
        variant === 'outline' && styles.buttonOutline,
        variant === 'danger' && styles.buttonDanger,
        isDisabled && { opacity: 0.55 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={variant === 'outline' ? colors.orange : colors.white} />
      ) : (
        <Text
          style={[
            styles.buttonText,
            variant === 'outline' && { color: colors.orange },
          ]}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

export function Alert({ tone = 'error', children }: { tone?: 'error' | 'info'; children: ReactNode }) {
  return (
    <View
      style={[
        styles.alert,
        { backgroundColor: tone === 'error' ? '#fef2f2' : colors.orangeSoft },
      ]}
    >
      <Text style={{ color: tone === 'error' ? colors.red : colors.orange, fontSize: 13 }}>
        {children}
      </Text>
    </View>
  );
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'green' | 'amber' | 'red' }) {
  const background =
    tone === 'green'
      ? '#d1fae5'
      : tone === 'amber'
        ? '#fef3c7'
        : tone === 'red'
          ? '#fee2e2'
          : colors.stone100;
  const color =
    tone === 'green'
      ? colors.green
      : tone === 'amber'
        ? colors.amber
        : tone === 'red'
          ? colors.red
          : colors.stone700;
  return (
    <View style={[styles.badge, { backgroundColor: background }]}>
      <Text style={{ color, fontSize: 11, fontWeight: '700' }}>{children}</Text>
    </View>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

export const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.orangeSoft,
    padding: 16,
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.stone200,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.stone900,
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 14,
    color: colors.stone700,
    marginBottom: 12,
    lineHeight: 20,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.stone700,
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  field: {
    marginBottom: 12,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.stone200,
    borderRadius: 10,
    backgroundColor: colors.white,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.stone900,
  },
  button: {
    backgroundColor: colors.orange,
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  buttonOutline: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.orange,
  },
  buttonDanger: {
    backgroundColor: colors.red,
  },
  buttonText: {
    color: colors.white,
    fontWeight: '700',
    fontSize: 15,
  },
  alert: {
    borderRadius: 10,
    padding: 10,
    marginBottom: 10,
  },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
});
