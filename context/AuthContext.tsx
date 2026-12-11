'use client';

import { createContext, useContext, useState, useEffect, useRef, ReactNode, useCallback, useMemo } from 'react';
import api from '@/services/api';
import { clearAllAttendanceCaches } from '@/lib/offlineAttendance';

/**
 * ล้างข้อมูลและแคชของผู้ใช้ทั้งหมดใน localStorage เมื่อออกจากระบบ หรือเมื่อ Session หมดอายุ
 * เก็บไว้เฉพาะค่าที่ไม่เป็นข้อมูลส่วนตัว (เช่น ธีมสี, สถานะ Sidebar, อีเมลที่กดจำไว้)
 */
export function clearUserSessionData(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    localStorage.removeItem('attendance_autosave');
    localStorage.removeItem('slp_recent_student_codes');

    // ล้างแคชออฟไลน์ทั้งหมด (รายชื่อนักเรียนและสถานะการเช็คชื่อ)
    clearAllAttendanceCaches();

    // ล้างแคชที่อาจตกค้างอื่นๆ ของผู้ใช้
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key) continue;
      if (
        key.startsWith('grades_pdf_') ||
        key.startsWith('scores_start_date_')
      ) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch (err) {
    console.warn('[AuthContext] Failed to clear user session data:', err);
  }
}

export interface User {
  id: number;
  email: string;
  name: string;
  role: string;
  avatar?: string | null;
  emailVerified?: boolean;
  createdAt?: string;
  hasPassword?: boolean;
  isGoogleUser?: boolean;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string, rememberMe?: boolean, turnstileToken?: string) => Promise<{ token: string; user: User }>;
  register: (name: string, email: string, password: string, turnstileToken?: string) => Promise<{ message: string; email: string; requireVerification?: boolean; token?: string; user?: User }>;
  verifyEmail: (email: string, code: string) => Promise<{ token: string; user: User }>;
  resendCode: (email: string) => Promise<{ message: string }>;
  googleLogin: (credential: string) => Promise<{ token: string; user: User }>;
  logout: () => void;
  updateUser: (updatedUser: Partial<User>) => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

// BroadcastChannel for cross-tab auth state synchronization without localStorage
const AUTH_CHANNEL_NAME = 'smart_lesson_auth_sync';

export function AuthProvider({
  children,
  initialUser,
}: {
  children: ReactNode;
  initialUser?: User | null;
}) {
  const hasInitialUser = initialUser !== undefined;
  const hasInitialUserRef = useRef(hasInitialUser);
  const hasInitialSessionRef = useRef(Boolean(initialUser));
  const [user, setUser] = useState<User | null>(initialUser ?? null);
  const [loading, setLoading] = useState(!hasInitialUser);

  const fetchProfile = useCallback(async () => {
    try {
      const { data } = await api.get('/auth/profile');
      if (data?.user) {
        setUser(data.user);
        return data.user;
      } else {
        clearUserSessionData();
        setUser(null);
        if (typeof document !== 'undefined') {
          document.cookie = 'logged_in=; Max-Age=0; path=/;';
        }
        return null;
      }
    } catch {
      clearUserSessionData();
      setUser(null);
      if (typeof document !== 'undefined') {
        document.cookie = 'logged_in=; Max-Age=0; path=/;';
      }
      return null;
    }
  }, []);

  useEffect(() => {
    // Purge any legacy token/user remnants and session data if unauthenticated
    if (!hasInitialSessionRef.current) {
      clearUserSessionData();
    }

    if (!hasInitialUserRef.current) {
      const initAuth = async () => {
        await fetchProfile();
        setLoading(false);
      };
      initAuth();
    } else if (hasInitialSessionRef.current && typeof document !== 'undefined') {
      document.cookie = 'logged_in=true; Max-Age=2592000; path=/; SameSite=Lax';
    }

    // Listen for global 401 Unauthorized event
    const handleUnauthorized = () => {
      clearUserSessionData();
      setUser(null);
    };

    // Cross-tab synchronization via BroadcastChannel
    let authChannel: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        authChannel = new BroadcastChannel(AUTH_CHANNEL_NAME);
        authChannel.onmessage = (event) => {
          if (event.data?.type === 'LOGOUT') {
            clearUserSessionData();
            setUser(null);
          } else if (event.data?.type === 'LOGIN') {
            fetchProfile();
          }
        };
      } catch {
        // Fallback gracefully if BroadcastChannel fails
      }
    }

    window.addEventListener('auth:unauthorized', handleUnauthorized);

    return () => {
      window.removeEventListener('auth:unauthorized', handleUnauthorized);
      if (authChannel) {
        authChannel.close();
      }
    };
  }, [fetchProfile]);

  const notifyTabs = useCallback((type: 'LOGIN' | 'LOGOUT') => {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
        channel.postMessage({ type });
        channel.close();
      } catch {
        // Ignore
      }
    }
  }, []);

  const login = useCallback(async (email: string, password: string, rememberMe?: boolean, turnstileToken?: string) => {
    const { data } = await api.post('/auth/login', { email, password, rememberMe, turnstileToken });
    // Cookie is set securely by server via Set-Cookie header (httpOnly, Secure, SameSite)
    setUser(data.user);
    notifyTabs('LOGIN');
    return data;
  }, [notifyTabs]);

  const register = useCallback(async (name: string, email: string, password: string, turnstileToken?: string) => {
    const { data } = await api.post('/auth/register', { name, email, password, turnstileToken });
    if (data.user) {
      setUser(data.user);
      notifyTabs('LOGIN');
    }
    return data;
  }, [notifyTabs]);

  const verifyEmail = useCallback(async (email: string, code: string) => {
    const { data } = await api.post('/auth/verify-email', { email, code });
    if (data.user) {
      setUser(data.user);
      notifyTabs('LOGIN');
    }
    return data;
  }, [notifyTabs]);

  const resendCode = useCallback(async (email: string) => {
    const { data } = await api.post('/auth/resend-code', { email });
    return data;
  }, []);

  const googleLogin = useCallback(async (credential: string) => {
    const { data } = await api.post('/auth/google', { credential });
    setUser(data.user);
    notifyTabs('LOGIN');
    return data;
  }, [notifyTabs]);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Ignore network errors during logout
    } finally {
      clearUserSessionData();
      if (typeof window !== 'undefined') {
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_CACHE' });
        }
        if ('caches' in window) {
          caches.keys().then((names) => names.forEach((n) => caches.delete(n))).catch(() => {});
        }
      }
      if (typeof document !== 'undefined') {
        document.cookie = 'logged_in=; Max-Age=0; path=/;';
      }
      setUser(null);
      notifyTabs('LOGOUT');
    }
  }, [notifyTabs]);

  const updateUser = useCallback((updatedFields: Partial<User>) => {
    setUser((prev) => {
      if (!prev) return null;
      return { ...prev, ...updatedFields };
    });
  }, []);

  const contextValue = useMemo(
    () => ({ user, loading, login, register, verifyEmail, resendCode, googleLogin, logout, updateUser }),
    [user, loading, login, register, verifyEmail, resendCode, googleLogin, logout, updateUser]
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
