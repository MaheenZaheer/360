'use client';

import React, { createContext, useContext, useState, useCallback, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { Business } from '@/lib/types';

interface BusinessContextValue {
  business: Business;
  businesses: Business[];
  switchBusiness: (businessId: string) => void;
  addBusinessToContext: (newBiz: Business) => void;
  updateCurrentBusiness: (updated: Business) => void;
  user: {
    id: string;
    email: string;
  };
}

const BusinessContext = createContext<BusinessContextValue | null>(null);

interface BusinessProviderProps {
  initialBusiness: Business;
  initialBusinesses: Business[];
  user: { id: string; email: string };
  children: ReactNode;
}

export const ACTIVE_BUSINESS_COOKIE = 'feedback360_active_business';

export function BusinessProvider({
  initialBusiness,
  initialBusinesses,
  user,
  children,
}: BusinessProviderProps) {
  const router = useRouter();
  const [businesses, setBusinesses] = useState<Business[]>(
    initialBusinesses.length > 0 ? initialBusinesses : [initialBusiness]
  );
  const [business, setBusiness] = useState<Business>(initialBusiness);

  const switchBusiness = useCallback(
    (businessId: string) => {
      const target = businesses.find((b) => b.id === businessId);
      if (!target) return;
      document.cookie = `${ACTIVE_BUSINESS_COOKIE}=${encodeURIComponent(target.id)}; path=/; max-age=${60 * 60 * 24 * 90}; SameSite=Lax`;
      setBusiness(target);
      router.refresh();
    },
    [businesses, router]
  );

  const addBusinessToContext = useCallback(
    (newBiz: Business) => {
      setBusinesses((prev) => [...prev, newBiz]);
      document.cookie = `${ACTIVE_BUSINESS_COOKIE}=${encodeURIComponent(newBiz.id)}; path=/; max-age=${60 * 60 * 24 * 90}; SameSite=Lax`;
      setBusiness(newBiz);
      router.refresh();
    },
    [router]
  );

  const updateCurrentBusiness = useCallback((updated: Business) => {
    setBusiness(updated);
    setBusinesses((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
  }, []);

  return (
    <BusinessContext.Provider
      value={{
        business,
        businesses,
        switchBusiness,
        addBusinessToContext,
        updateCurrentBusiness,
        user,
      }}
    >
      {children}
    </BusinessContext.Provider>
  );
}

export function useBusiness(): BusinessContextValue {
  const context = useContext(BusinessContext);
  if (!context) {
    throw new Error('useBusiness must be used within a BusinessProvider');
  }
  return context;
}

export { BusinessContext };
