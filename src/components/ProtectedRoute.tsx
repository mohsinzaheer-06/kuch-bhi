import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { IS_CLERK_CONFIGURED } from '../config/clerk';
import { useStore } from '../context/StoreContext';

export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, authLoading } = useStore();
  const location = useLocation();

  if (authLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4">
        <div className="text-center space-y-2.5">
          <div className="w-8 h-8 rounded-full border-2 border-[#E8DDCC] border-t-[#263B32] animate-spin mx-auto" />
          <p className="text-xs font-medium text-[#57534E]">Checking your account...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    const returnTo = `${location.pathname}${location.search}`;
    const isCheckout =
      location.pathname.startsWith('/checkout') ||
      location.pathname.startsWith('/order-confirmation');
    const reasonParam = isCheckout ? '&reason=checkout' : '';
    const authBase = IS_CLERK_CONFIGURED ? '/sign-in' : '/login';
    return (
      <Navigate
        to={`${authBase}?redirect=${encodeURIComponent(returnTo)}${reasonParam}`}
        replace
      />
    );
  }

  return <>{children}</>;
}
