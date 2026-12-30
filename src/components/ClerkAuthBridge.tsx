import { useEffect } from 'react';
import { useAuth, useClerk, useUser } from '@clerk/react';
import { useNavigate } from 'react-router-dom';
import {
  CHECKOUT_REDIRECT_STORAGE_KEY,
  sanitizeRedirectPath,
} from '../config/clerk';
import { useStore } from '../context/StoreContext';

/**
 * Invisible bridge mounted inside <ClerkProvider> that keeps StoreContext
 * synchronized with Clerk's session without storing OAuth or session tokens
 * in localStorage. Also restores checkout redirects after Google/Apple OAuth.
 */
export function ClerkAuthBridge() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user: clerkUser } = useUser();
  const { signOut, openUserProfile } = useClerk();
  const { applyClerkBridge, user: storeUser } = useStore();
  const navigate = useNavigate();

  useEffect(() => {
    const primaryEmail =
      clerkUser?.primaryEmailAddress?.emailAddress ||
      clerkUser?.emailAddresses?.[0]?.emailAddress ||
      '';
    const primaryPhone =
      clerkUser?.primaryPhoneNumber?.phoneNumber ||
      clerkUser?.phoneNumbers?.[0]?.phoneNumber ||
      '';
    const combinedName =
      clerkUser?.fullName ||
      [clerkUser?.firstName, clerkUser?.lastName].filter(Boolean).join(' ') ||
      clerkUser?.username ||
      '';

    applyClerkBridge({
      isLoaded,
      isSignedIn: Boolean(isSignedIn),
      clerkUserId: clerkUser?.id,
      fullName: combinedName.trim(),
      email: primaryEmail.trim().toLowerCase(),
      phone: primaryPhone.trim(),
      imageUrl: clerkUser?.imageUrl || '',
      getToken,
      signOut: async () => {
        await signOut();
      },
      openUserProfile: () => openUserProfile(),
    });
  }, [
    isLoaded,
    isSignedIn,
    clerkUser,
    getToken,
    signOut,
    openUserProfile,
    applyClerkBridge,
  ]);

  // After Google or Apple OAuth callback completes, redirect back to pending checkout route
  useEffect(() => {
    if (!isLoaded || !isSignedIn || !storeUser) return;
    if (window.location.pathname.includes('sso-callback')) return;
    try {
      const pending = sessionStorage.getItem(CHECKOUT_REDIRECT_STORAGE_KEY);
      if (pending) {
        sessionStorage.removeItem(CHECKOUT_REDIRECT_STORAGE_KEY);
        const safeTarget = sanitizeRedirectPath(pending, '/checkout');
        if (window.location.pathname + window.location.search !== safeTarget) {
          navigate(safeTarget, { replace: true });
        }
      }
    } catch {
      // ignore sessionStorage errors
    }
  }, [isLoaded, isSignedIn, storeUser, navigate]);

  return null;
}
