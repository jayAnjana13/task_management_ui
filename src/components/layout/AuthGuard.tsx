'use client';

import React, { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuthStore } from '@/stores/authStore';
import { LoadingOverlay } from '@/components/ui';
import { storage } from '@/lib/utils';

interface AuthGuardProps {
  children: React.ReactNode;
}

export function AuthGuard({ children }: AuthGuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated, isLoading, refreshUser, logout, user } = useAuthStore();

  useEffect(() => {
    const token = storage.get('accessToken');
    
    if (token && !user) {
      refreshUser().then((ok) => {
        if (!ok && !isPublicRoute(pathname)) {
          router.push('/login');
        }
      });
    } else if (!token) {
      if (isAuthenticated) {
        logout();
      }
      if (!isPublicRoute(pathname)) {
        router.push('/login');
      }
    }
  }, [pathname, refreshUser, router, user, isAuthenticated, logout]);

  if (isLoading) {
    return <LoadingOverlay message="Checking authentication..." />;
  }

  if (!isAuthenticated && !isPublicRoute(pathname)) {
    return <LoadingOverlay message="Redirecting..." />;
  }

  return <>{children}</>;
}

function isPublicRoute(pathname: string | null): boolean {
  if (!pathname) return false;
  const publicRoutes = ['/login', '/register', '/forgot-password', '/'];
  return publicRoutes.includes(pathname);
}
