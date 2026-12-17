'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { User } from '../types/kanban.types';
import { apiClient } from '../lib/api-client';
import { getQueryClient } from '../lib/query-client';
import { getSocket, disconnectSocket } from '../lib/socket';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string, redirectTo?: string | null) => Promise<void>;
  register: (
    name: string,
    email: string,
    password: string,
    redirectTo?: string | null,
  ) => Promise<void>;
  logout: (redirectTo?: string) => Promise<void>;
  updateUser: (updated: Partial<User>) => void;
}

function resolveSafePostAuthRedirect(redirectTo?: string | null): string {
  if (redirectTo && redirectTo.startsWith('/') && !redirectTo.startsWith('//')) {
    return redirectTo;
  }
  if (typeof window !== 'undefined') {
    const pendingToken = sessionStorage.getItem('pending_invitation_token');
    if (pendingToken) {
      return `/invitations/accept?token=${encodeURIComponent(pendingToken)}`;
    }
  }
  return '/workspaces';
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  useEffect(() => {
    async function loadUser() {
      const storedToken = localStorage.getItem('access_token');
      const storedUser = localStorage.getItem('kanban_user');

      if (storedUser) {
        try {
          setUser(JSON.parse(storedUser));
        } catch (_) {}
      }

      if (storedToken) {
        try {
          const res = await apiClient.get<User>('/users/me');
          setUser(res.data);
          localStorage.setItem('kanban_user', JSON.stringify(res.data));
          getSocket(storedToken);
        } catch (err) {
          localStorage.removeItem('access_token');
          localStorage.removeItem('kanban_user');
          setUser(null);
        }
      }
      setIsLoading(false);
    }

    loadUser();
  }, []);

  const login = async (
    email: string,
    password: string,
    redirectTo?: string | null,
  ) => {
    const res = await apiClient.post<{
      user: User;
      accessToken: string;
      refreshToken: string;
    }>('/auth/login', { email, password });

    const { user: userData, accessToken, refreshToken } = res.data;
    getQueryClient().clear();
    localStorage.setItem('access_token', accessToken);
    if (refreshToken) localStorage.setItem('refresh_token', refreshToken);
    localStorage.setItem('kanban_user', JSON.stringify(userData));

    setUser(userData);
    getSocket(accessToken);
    router.push(resolveSafePostAuthRedirect(redirectTo));
  };

  const register = async (
    name: string,
    email: string,
    password: string,
    redirectTo?: string | null,
  ) => {
    const res = await apiClient.post<{
      user: User;
      accessToken: string;
      refreshToken: string;
    }>('/auth/register', { name, email, password });

    const { user: userData, accessToken, refreshToken } = res.data;
    getQueryClient().clear();
    localStorage.setItem('access_token', accessToken);
    if (refreshToken) localStorage.setItem('refresh_token', refreshToken);
    localStorage.setItem('kanban_user', JSON.stringify(userData));

    setUser(userData);
    getSocket(accessToken);
    router.push(resolveSafePostAuthRedirect(redirectTo));
  };

  const logout = async (redirectTo = '/login') => {
    try {
      await apiClient.post('/auth/logout');
    } catch (_) {}

    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('kanban_user');
    getQueryClient().clear();
    disconnectSocket();
    setUser(null);
    router.push(redirectTo);
  };

  const updateUser = (updated: Partial<User>) => {
    if (user) {
      const newUser = { ...user, ...updated };
      setUser(newUser);
      localStorage.setItem('kanban_user', JSON.stringify(newUser));
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login,
        register,
        logout,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
