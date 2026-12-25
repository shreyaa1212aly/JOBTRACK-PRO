import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ApiError,
  authApi,
  clearToken,
  getToken,
  setToken,
  setUnauthorizedHandler,
} from '../api/client.js';

const AuthContext = createContext(null);

function isVerifiedUser(candidate) {
  return Boolean(candidate && candidate.email_verified === true);
}

export function AuthProvider({ children }) {
  const [token, setTokenState] = useState(() => getToken());
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(getToken()));

  const handleUnauthorized = useCallback(() => {
    clearToken();
    setTokenState(null);
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(handleUnauthorized);
    return () => setUnauthorizedHandler(null);
  }, [handleUnauthorized]);

  useEffect(() => {
    let active = true;
    const storedToken = getToken();

    if (!storedToken) {
      setLoading(false);
      return undefined;
    }

    setLoading(true);
    authApi
      .me()
      .then((res) => {
        if (!active) return;
        if (!isVerifiedUser(res?.user)) {
          clearToken();
          setTokenState(null);
          setUser(null);
          return;
        }
        setUser(res.user);
      })
      .catch(() => {
        if (!active) return;
        clearToken();
        setTokenState(null);
        setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (credentials) => {
    try {
      const res = await authApi.login(credentials);
      if (!res?.token || !isVerifiedUser(res?.user)) {
        clearToken();
        setTokenState(null);
        setUser(null);
        throw new ApiError(
          403,
          'EMAIL_NOT_VERIFIED',
          'Please verify your email address before signing in.',
          [
            {
              field: 'email',
              email: res?.user?.email || credentials?.email || '',
              requiresVerification: true,
              verificationSent: Boolean(res?.emailSent),
            },
          ]
        );
      }
      setToken(res.token);
      setTokenState(res.token);
      setUser(res.user);
      return res.user;
    } catch (err) {
      clearToken();
      setTokenState(null);
      setUser(null);
      throw err;
    }
  }, []);

  const register = useCallback(async (data) => {
    const res = await authApi.register(data);
    clearToken();
    setTokenState(null);
    setUser(null);
    return res;
  }, []);

  const verifyEmail = useCallback(async (data) => {
    const res = await authApi.verifyEmail(data);
    if (!res?.token || !isVerifiedUser(res?.user)) {
      clearToken();
      setTokenState(null);
      setUser(null);
      throw new ApiError(
        403,
        'EMAIL_NOT_VERIFIED',
        'Email verification could not be completed. Please try again.'
      );
    }
    setToken(res.token);
    setTokenState(res.token);
    setUser(res.user);
    return res.user;
  }, []);

  const resendVerification = useCallback(async (data) => {
    return authApi.resendVerification(data);
  }, []);

  const logout = useCallback(async () => {
    try {
      if (getToken()) {
        await authApi.logout();
      }
    } catch {
      // Clear local session regardless of network/server logout error
    } finally {
      clearToken();
      setTokenState(null);
      setUser(null);
    }
  }, []);

  const updateProfile = useCallback(async (data) => {
    const res = await authApi.updateProfile(data);
    if (!isVerifiedUser(res?.user)) {
      clearToken();
      setTokenState(null);
      setUser(null);
      return null;
    }
    setUser(res.user);
    return res.user;
  }, []);

  const changePassword = useCallback(async (data) => {
    const res = await authApi.changePassword(data);
    if (res?.user && !isVerifiedUser(res.user)) {
      clearToken();
      setTokenState(null);
      setUser(null);
      return res;
    }
    if (res?.token) {
      setToken(res.token);
      setTokenState(res.token);
    }
    if (res?.user) {
      setUser(res.user);
    }
    return res;
  }, []);

  const refreshUser = useCallback(async () => {
    const res = await authApi.me();
    if (!isVerifiedUser(res?.user)) {
      clearToken();
      setTokenState(null);
      setUser(null);
      return null;
    }
    setUser(res.user);
    return res.user;
  }, []);

  const value = useMemo(
    () => ({
      user,
      token,
      loading,
      isAuthenticated: Boolean(token && isVerifiedUser(user)),
      login,
      register,
      verifyEmail,
      resendVerification,
      logout,
      updateProfile,
      changePassword,
      refreshUser,
    }),
    [
      user,
      token,
      loading,
      login,
      register,
      verifyEmail,
      resendVerification,
      logout,
      updateProfile,
      changePassword,
      refreshUser,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
