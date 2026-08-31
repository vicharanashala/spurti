import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, tokenStore } from '../lib/api.js';
import { connectSocket, disconnectSocket } from '../lib/socket.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // On mount, restore the session from a stored token (with silent refresh via the api client).
  useEffect(() => {
    let cancelled = false;
    if (!tokenStore.access) {
      setLoading(false);
      return;
    }
    api('/auth/me')
      .then((d) => {
        if (cancelled) return;
        setUser(d.user);
        connectSocket();
      })
      .catch(() => tokenStore.clear())
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email, password) => {
    const d = await api('/auth/login', { method: 'POST', body: { email, password }, auth: false });
    tokenStore.set(d);
    setUser(d.user);
    connectSocket();
    return d.user;
  }, []);

  const register = useCallback(async (payload) => {
    const d = await api('/auth/register', { method: 'POST', body: payload, auth: false });
    tokenStore.set(d);
    setUser(d.user);
    connectSocket();
    return d.user;
  }, []);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    tokenStore.clear();
    setUser(null);
    disconnectSocket();
  }, []);

  // Bootstrap a session from an LTI 1.3 launch (server redirects here with ?token=...).
  // Just stores the token and validates via /auth/me.
  const acceptLaunchToken = useCallback(async (accessToken) => {
    tokenStore.set({ accessToken });
    const d = await api('/auth/me');
    setUser(d.user);
    connectSocket();
    return d.user;
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, acceptLaunchToken }}>{children}</AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
