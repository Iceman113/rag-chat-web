import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { login as apiLogin, fetchMe, logout as apiLogout } from '../api/authApi.js';
import { tokenStore } from './tokenStore.js';
import { CHAT_TOKEN, ADMIN_TOKEN } from '../api/config.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(true);

  // Validate a stored token on mount.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (tokenStore.get()) {
        const me = await fetchMe().catch(() => null);
        if (!cancelled && me) setUser(me.user || me);
      }
      if (!cancelled) setInitializing(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (username, password) => {
    const { user: u } = await apiLogin(username, password);
    setUser(u || { username });
    return u;
  }, []);

  const logout = useCallback(() => {
    apiLogout();
    setUser(null);
  }, []);

  // If dev tokens are provided via env, we can bypass the login screen entirely.
  const hasEnvTokens = Boolean(CHAT_TOKEN && ADMIN_TOKEN);
  const isAuthenticated = Boolean(user) || Boolean(tokenStore.get()) || hasEnvTokens;

  return (
    <AuthContext.Provider value={{ user, initializing, isAuthenticated, hasEnvTokens, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
