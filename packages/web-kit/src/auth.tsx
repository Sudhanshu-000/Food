'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type {
  AuthSessionPayload,
  AuthSessionResponse,
  AuthenticatedUser,
  TermsAudience,
  LoginInput,
  OtpDispatchResult,
  RegisterInput,
  RegisterResponse,
  SendOtpInput,
  VerifyOtpInput,
} from '@ghar-ka-khana/shared-types';
import { api } from './api';

export interface MeResponse {
  user: AuthenticatedUser;
  nextStep: NonNullable<AuthSessionResponse['nextStep']>;
  terms?: {
    audience: TermsAudience;
    accepted: boolean;
    activeVersion: number;
    acceptedVersion: number | null;
    acceptedAt: string | null;
    title: string;
  } | null;
  wallet: { balance: number; currency: string; isFrozen: boolean } | null;
  profiles: {
    customer: Record<string, unknown> | null;
    seller: Record<string, unknown> | null;
    delivery: Record<string, unknown> | null;
  };
}

export type NextStep = NonNullable<AuthSessionResponse['nextStep']>;

interface AuthContextValue {
  user: AuthenticatedUser | null;
  nextStep: NextStep | null;
  me: MeResponse | null;
  /** False until the initial `/auth/me` + refresh probe has finished. */
  ready: boolean;
  loading: boolean;
  isAuthenticated: boolean;
  login: (input: LoginInput) => Promise<AuthSessionPayload>;
  register: (input: RegisterInput) => Promise<RegisterResponse>;
  verifyOtp: (input: VerifyOtpInput) => Promise<AuthSessionPayload>;
  sendOtp: (input: SendOtpInput) => Promise<OtpDispatchResult>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<MeResponse | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthenticatedUser | null>(null);
  const [nextStep, setNextStep] = useState<NextStep | null>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);

  const applyMe = useCallback((payload: MeResponse) => {
    setMe(payload);
    setUser(payload.user);
    setNextStep(payload.nextStep);
  }, []);

  const refreshMe = useCallback(async (): Promise<MeResponse | null> => {
    const payload = await api.get<MeResponse>('/auth/me', { silent: true });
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
        const existing = await api.get<MeResponse>('/auth/me', { silent: true });
        if (existing?.user) {
          if (active) applyMe(existing);
          return;
        }
        // Access cookie may have expired — rotate using the HTTP-only refresh cookie.
        const refreshed = await api.post<AuthSessionPayload>('/auth/refresh', {}, { silent: true });
        if (refreshed?.user) {
          const latest = await api.get<MeResponse>('/auth/me', { silent: true });
          if (active) {
            if (latest?.user) applyMe(latest);
            else {
              setUser(refreshed.user);
              setNextStep(refreshed.nextStep ?? null);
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
    async (payload: AuthSessionPayload) => {
      setUser(payload.user);
      setNextStep(payload.nextStep ?? null);
      await refreshMe();
    },
    [refreshMe],
  );

  const login = useCallback(
    async (input: LoginInput) => {
      setLoading(true);
      try {
        const payload = await api.post<AuthSessionPayload>('/auth/login', input);
        await adoptSession(payload);
        return payload;
      } finally {
        setLoading(false);
      }
    },
    [adoptSession],
  );

  const register = useCallback(
    async (input: RegisterInput) => {
      setLoading(true);
      try {
        const payload = await api.post<RegisterResponse>('/auth/register', input);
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
    async (input: VerifyOtpInput) => {
      setLoading(true);
      try {
        const payload = await api.post<AuthSessionPayload>('/auth/otp/verify', input);
        await adoptSession(payload);
        return payload;
      } finally {
        setLoading(false);
      }
    },
    [adoptSession],
  );

  const sendOtp = useCallback((input: SendOtpInput) => {
    return api.post<OtpDispatchResult>('/auth/otp/send', input);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', { allDevices: false }, { silent: true });
    } finally {
      setUser(null);
      setNextStep(null);
      setMe(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      nextStep,
      me,
      ready,
      loading,
      isAuthenticated: Boolean(user),
      login,
      register,
      verifyOtp,
      sendOtp,
      logout,
      refreshMe,
    }),
    [user, nextStep, me, ready, loading, login, register, verifyOtp, sendOtp, logout, refreshMe],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
