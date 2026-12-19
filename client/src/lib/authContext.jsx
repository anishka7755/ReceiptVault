import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, refreshAccessToken, setAccessToken } from './api.js';
import { clearRecentSearches } from './expenseSearch.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isOffline, setIsOffline] = useState(false);
  const [status, setStatus] = useState('loading'); // 'loading' | 'authenticated' | 'unauthenticated'

  // Keeps trying while the server wakes up or the connection is down
  useEffect(() => {
    let cancelled = false;
    let timer;
    let tries = 0;
    async function openSession() {
      try {
        const data = await refreshAccessToken();
        if (cancelled) return;
        setIsOffline(false);
        setUser(data?.user ?? null);
        setStatus(data?.user ? 'authenticated' : 'unauthenticated');
      } catch {
        if (cancelled) return;
        setIsOffline(!navigator.onLine);
        tries += 1;
        timer = setTimeout(openSession, Math.min(1000 * tries, 5000));
      }
    }
    openSession();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  const register = useCallback(async ({ email, password, displayName }) => {
    const data = await apiFetch('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, displayName }),
    });
    setAccessToken(data.accessToken);
    setUser(data.user);
    setStatus('authenticated');
    return data.user;
  }, []);

  const login = useCallback(async ({ email, password }) => {
    const data = await apiFetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAccessToken(data.accessToken);
    setUser(data.user);
    setStatus('authenticated');
    return data.user;
  }, []);

  const userId = user?.id;
  // Forgets the user in this browser. Enough on its own once the account is deleted.
  const endSession = useCallback(() => {
    clearRecentSearches(userId);
    setAccessToken(null);
    setUser(null);
    setStatus('unauthenticated');
  }, [userId]);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // Signed out here even if the server did not hear it
    } finally {
      endSession();
    }
  }, [endSession]);

  const updateUser = useCallback((changes) => setUser((prev) => ({ ...prev, ...changes })), []);

  const value = {
    user,
    status,
    isOffline,
    register,
    login,
    logout,
    endSession,
    updateUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
