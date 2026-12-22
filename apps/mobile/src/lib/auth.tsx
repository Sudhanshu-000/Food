import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  api,
  clearTokens,
  getRefreshToken,
  loadStoredTokens,
  saveTokens,
} from './api';

export type UserRole = 'CUSTOMER' | 'SELLER' | 'DELIVERY_PARTNER' | 'ADMIN' | 'SUPER_ADMIN';

export type NextStep =
  | 'VERIFY_MOBILE'
  | 'VERIFY_EMAIL'
  | 'ACCEPT_TERMS'
  | 'COMPLETE_CUSTOMER_PROFILE'
  | 'COMPLETE_SELLER_PROFILE'
  | 'COMPLETE_DELIVERY_PROFILE'
  | 'WAIT_FOR_ADMIN_APPROVAL'
  | 'DONE';

export interface MobileUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  status: string;
  emailVerified?: boolean;
  phoneVerified?: boolean;
}

export interface TermsInfo {
  audience: string;
  accepted: boolean;
  activeVersion: number;
  acceptedVersion: number | null;
  acceptedAt: string | null;
  title: string;
}

export interface MeProfile {
  user: MobileUser;
  nextStep: NextStep;
  terms?: TermsInfo | null;
  wallet: { balance: number; currency: string; isFrozen: boolean } | null;
  profiles: {
    customer: Record<string, unknown> | null;
    seller: Record<string, unknown> | null;
    delivery: Record<string, unknown> | null;
  };
}

interface SessionPayload {
  user: MobileUser;
  tokens?: { accessToken: string; expiresIn?: number };
  refreshToken?: string;
  nextStep?: NextStep | null;
}

interface RegisterPayload {
  user: MobileUser;
  nextStep?: NextStep | null;
  verification?: {
    mobile?: { devOtp?: string | null; requiresFirebase?: boolean };
    email?: { devOtp?: string | null; delivered?: boolean };
  };
}

interface OtpDispatch {
  channel: 'MOBILE' | 'EMAIL';
  identifierMasked?: string;
  sent?: boolean;
  delivered?: boolean;
  requiresFirebase?: boolean;
  devOtp?: string;
  resendAfterSeconds?: number;
  message?: string;
}

interface AuthContextValue {
  user: MobileUser | null;
  me: MeProfile | null;
  nextStep: NextStep | null;
  ready: boolean;
  loading: boolean;
  login: (input: { identifier: string; password: string }) => Promise<SessionPayload>;
  register: (input: {
    name: string;
    email: string;
    phone: string;
    password: string;
    role: 'CUSTOMER' | 'SELLER' | 'DELIVERY_PARTNER';
  }) => Promise<RegisterPayload>;
  verifyOtp: (input: {
    channel: 'MOBILE' | 'EMAIL';
    identifier: string;
    otp: string;
    purpose?: 'REGISTRATION' | 'LOGIN' | 'RESET_PASSWORD' | 'CHANGE_CONTACT';
  }) => Promise<SessionPayload>;
  sendOtp: (input: {
    channel: 'MOBILE' | 'EMAIL';
    identifier: string;
    purpose?: 'REGISTRATION' | 'LOGIN' | 'RESET_PASSWORD' | 'CHANGE_CONTACT';
  }) => Promise<OtpDispatch>;
  refreshMe: () => Promise<MeProfile | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function applyTokens(payload: SessionPayload): Promise<void> {
  if (payload.tokens?.accessToken) {
    return saveTokens({
      accessToken: payload.tokens.accessToken,
      refreshToken: payload.refreshToken,
    });
  }
  return Promise.resolve();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<MobileUser | null>(null);
  const [me, setMe] = useState<MeProfile | null>(null);
  const [nextStep, setNextStep] = useState<NextStep | null>(null);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);

  const applyMe = useCallback((payload: MeProfile) => {
    setMe(payload);
    setUser(payload.user);
    setNextStep(payload.nextStep);
  }, []);

  const refreshMe = useCallback(async (): Promise<MeProfile | null> => {
    const payload = await api.get<MeProfile>('/auth/me', { silent: true });
    if (payload?.user) {
      applyMe(payload);
      return payload;
    }
    return null;
  }, [applyMe]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await loadStoredTokens();
        const profile = await api.get<MeProfile>('/auth/me', { silent: true });
        if (profile?.user) {
          if (active) applyMe(profile);
        } else if (getRefreshToken()) {
          const refreshed = await api.post<SessionPayload>(
            '/auth/refresh',
            { refreshToken: getRefreshToken() },
            { silent: true, skipAuth: true },
          );
          if (refreshed?.user) {
            await applyTokens(refreshed);
            const latest = await api.get<MeProfile>('/auth/me', { silent: true });
            if (active) {
              if (latest?.user) applyMe(latest);
              else {
                setUser(refreshed.user);
                setNextStep(refreshed.nextStep ?? null);
              }
            }
          }
        }
      } finally {
        if (active) setReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [applyMe]);

  const adoptSession = useCallback(
    async (payload: SessionPayload) => {
      await applyTokens(payload);
      setUser(payload.user);
      setNextStep(payload.nextStep ?? null);
      await refreshMe();
    },
    [refreshMe],
  );

  const login = useCallback(
    async (input: { identifier: string; password: string }) => {
      setLoading(true);
      try {
        const payload = await api.post<SessionPayload>('/auth/login', input, { skipAuth: true });
        await adoptSession(payload);
        return payload;
      } finally {
        setLoading(false);
      }
    },
    [adoptSession],
  );

  const register = useCallback(
    async (input: {
      name: string;
      email: string;
      phone: string;
      password: string;
      role: 'CUSTOMER' | 'SELLER' | 'DELIVERY_PARTNER';
    }) => {
      setLoading(true);
      try {
        const payload = await api.post<RegisterPayload>('/auth/register', input, { skipAuth: true });
        setUser(payload.user);
        setNextStep(payload.nextStep ?? null);
        return payload;
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const verifyOtp = useCallback(
    async (input: {
      channel: 'MOBILE' | 'EMAIL';
      identifier: string;
      otp: string;
      purpose?: 'REGISTRATION' | 'LOGIN' | 'RESET_PASSWORD' | 'CHANGE_CONTACT';
    }) => {
      setLoading(true);
      try {
        const payload = await api.post<SessionPayload>(
          '/auth/otp/verify',
          { ...input, purpose: input.purpose ?? 'REGISTRATION' },
          { skipAuth: true },
        );
        await adoptSession(payload);
        return payload;
      } finally {
        setLoading(false);
      }
    },
    [adoptSession],
  );

  const sendOtp = useCallback(
    (input: {
      channel: 'MOBILE' | 'EMAIL';
      identifier: string;
      purpose?: 'REGISTRATION' | 'LOGIN' | 'RESET_PASSWORD' | 'CHANGE_CONTACT';
    }) =>
      api.post<OtpDispatch>(
        '/auth/otp/send',
        { ...input, purpose: input.purpose ?? 'REGISTRATION' },
        { skipAuth: true },
      ),
    [],
  );

  const logout = useCallback(async () => {
    try {
      await api.post(
        '/auth/logout',
        { allDevices: false, refreshToken: getRefreshToken() },
        { silent: true },
      );
    } finally {
      await clearTokens();
      setUser(null);
      setMe(null);
      setNextStep(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      me,
      nextStep,
      ready,
      loading,
      login,
      register,
      verifyOtp,
      sendOtp,
      refreshMe,
      logout,
    }),
    [user, me, nextStep, ready, loading, login, register, verifyOtp, sendOtp, refreshMe, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
