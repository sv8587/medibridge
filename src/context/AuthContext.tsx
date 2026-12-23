import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, logOutFirebase, signInWithGoogle } from '../lib/firebase.ts';
import type { AuthUser } from '../lib/types.ts';
import type { LangCode } from '../lib/i18n.ts';

interface AuthContextValue {
  user: AuthUser | null;
  profile: Record<string, unknown> | null;
  unreadCount: number;
  loading: boolean;
  language: LangCode;
  largeText: boolean;
  highContrast: boolean;
  setLanguage: (lang: LangCode) => void;
  setLargeText: (val: boolean) => void;
  setHighContrast: (val: boolean) => void;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (payload: {
    fullName: string;
    email: string;
    password: string;
    role: 'patient' | 'pharmacist' | 'caregiver' | 'doctor';
    preferredLanguage: LangCode;
    phone?: string;
    age?: number;
    village?: string;
  }) => Promise<void>;
  loginWithGoogleAccount: () => Promise<void>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Custom session token lives strictly in React memory (never localStorage)
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [language, setLanguageState] = useState<LangCode>('en');
  const [largeText, setLargeTextState] = useState(false);
  const [highContrast, setHighContrastState] = useState(false);

  // Sync accessibility classes on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('a11y-large-text', largeText);
    root.classList.toggle('a11y-high-contrast', highContrast);
  }, [largeText, highContrast]);

  const getActiveToken = useCallback(async (): Promise<string | null> => {
    if (sessionToken) return sessionToken;
    const fbUser = auth.currentUser;
    if (fbUser) {
      return await fbUser.getIdToken();
    }
    return null;
  }, [sessionToken]);

  const apiFetch = useCallback(
    async (path: string, init: RequestInit = {}): Promise<Response> => {
      const token = await getActiveToken();
      const headers = new Headers(init.headers);
      if (token) headers.set('Authorization', `Bearer ${token}`);
      if (typeof init.body === 'string' && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(path, { ...init, headers });
    },
    [getActiveToken],
  );

  const loadMe = useCallback(async (explicitToken?: string | null) => {
    const token = explicitToken ?? (await getActiveToken());
    if (!token) {
      setUser(null);
      setProfile(null);
      setUnreadCount(0);
      setLoading(false);
      return;
    }
    try {
      const res = await fetch('/api/auth/me', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        if (!explicitToken) {
          setUser(null);
          setProfile(null);
        }
        setLoading(false);
        return;
      }
      const data = await res.json();
      setUser(data.user);
      setProfile(data.profile ?? null);
      setUnreadCount(data.unreadNotifications ?? 0);
      if (data.user?.preferredLanguage && ['en', 'hi', 'gu'].includes(data.user.preferredLanguage)) {
        setLanguageState(data.user.preferredLanguage);
      }
      if (data.profile?.largeTextEnabled !== undefined) {
        setLargeTextState(Boolean(data.profile.largeTextEnabled));
      }
      if (data.profile?.highContrastEnabled !== undefined) {
        setHighContrastState(Boolean(data.profile.highContrastEnabled));
      }
    } catch (err) {
      console.error('Failed to restore session:', err);
    } finally {
      setLoading(false);
    }
  }, [getActiveToken]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser && !sessionToken) {
        const idToken = await fbUser.getIdToken();
        await loadMe(idToken);
      } else if (!sessionToken) {
        setLoading(false);
      }
    });
    return () => unsub();
  }, [loadMe, sessionToken]);

  const loginWithEmail = async (email: string, password: string) => {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Sign in failed.');
    }
    setSessionToken(data.token);
    await loadMe(data.token);
  };

  const registerWithEmail = async (payload: {
    fullName: string;
    email: string;
    password: string;
    role: 'patient' | 'pharmacist' | 'caregiver' | 'doctor';
    preferredLanguage: LangCode;
    phone?: string;
    age?: number;
    village?: string;
  }) => {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Registration failed.');
    }
    setSessionToken(data.token);
    await loadMe(data.token);
  };

  const loginWithGoogleAccount = async () => {
    const cred = await signInWithGoogle();
    const idToken = await cred.user.getIdToken();
    setSessionToken(null);
    await loadMe(idToken);
  };

  const logout = async () => {
    setSessionToken(null);
    setUser(null);
    setProfile(null);
    setUnreadCount(0);
    setLargeTextState(false);
    setHighContrastState(false);
    if (auth.currentUser) {
      await logOutFirebase();
    }
  };

  const setLanguage = (lang: LangCode) => {
    setLanguageState(lang);
    if (user) {
      apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ preferredLanguage: lang }),
      }).catch(() => {});
    }
  };

  const setLargeText = (val: boolean) => {
    setLargeTextState(val);
    if (user?.role === 'patient') {
      apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ largeTextEnabled: val }),
      }).catch(() => {});
    }
  };

  const setHighContrast = (val: boolean) => {
    setHighContrastState(val);
    if (user?.role === 'patient') {
      apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ highContrastEnabled: val }),
      }).catch(() => {});
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        unreadCount,
        loading,
        language,
        largeText,
        highContrast,
        setLanguage,
        setLargeText,
        setHighContrast,
        loginWithEmail,
        registerWithEmail,
        loginWithGoogleAccount,
        logout,
        refreshMe: () => loadMe(),
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
