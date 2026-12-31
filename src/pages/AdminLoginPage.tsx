import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth, useClerk, useUser } from '@clerk/react';
import { ArrowLeft, Lock, LogOut } from 'lucide-react';
import { SeoHead } from '../components/SeoHead';
import { IS_CLERK_CONFIGURED } from '../config/clerk';
import { adminFetch, setAdminClerkTokenGetter } from '../components/admin/adminApi';
import type { AdminAuthStatus } from '../types';

function ClerkAdminSignInPanel({
  configError,
  onSuccess,
  skipAutoCheck,
}: {
  configError: string;
  onSuccess: () => void;
  skipAutoCheck: boolean;
}) {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user: clerkUser } = useUser();
  const { signOut } = useClerk();

  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const attemptedAutoRef = useRef(false);

  useEffect(() => {
    setAdminClerkTokenGetter(() => getToken());
    return () => setAdminClerkTokenGetter(null);
  }, [getToken]);

  const signedInEmail =
    clerkUser?.primaryEmailAddress?.emailAddress ||
    clerkUser?.emailAddresses?.[0]?.emailAddress ||
    '';

  const verifyWithServer = useCallback(async () => {
    setError('');
    setVerifying(true);
    const token = await getToken();
    if (!token) {
      setVerifying(false);
      setError('Could not retrieve your sign-in session. Please sign in again.');
      return;
    }

    const res = await adminFetch<AdminAuthStatus>(
      '/api/admin/auth/clerk',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      },
      { suppressUnauthorizedRedirect: true }
    );
    setVerifying(false);

    if (!res.ok) {
      setError(res.error || 'This email does not have administrator access.');
      return;
    }

    onSuccess();
  }, [getToken, onSuccess]);

  useEffect(() => {
    if (
      isLoaded &&
      isSignedIn &&
      !skipAutoCheck &&
      !configError &&
      !attemptedAutoRef.current
    ) {
      attemptedAutoRef.current = true;
      void verifyWithServer();
    }
  }, [isLoaded, isSignedIn, skipAutoCheck, configError, verifyWithServer]);

  const handleSwitchAccount = async () => {
    setError('');
    attemptedAutoRef.current = false;
    await signOut();
  };

  if (!isLoaded) {
    return (
      <div className="py-8 flex flex-col items-center justify-center gap-3">
        <div className="w-6 h-6 rounded-full border-2 border-[#E8DDCC] border-t-[#263B32] animate-spin" />
        <p className="text-xs text-[#57534E]">Loading authentication...</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {configError && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed"
        >
          {configError}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 leading-relaxed"
        >
          {error}
        </div>
      )}

      {isSignedIn ? (
        <div className="space-y-3">
          <div className="p-3.5 rounded-xl bg-[#FCF9F3] border border-[#E8DDCC] text-center space-y-1">
            <p className="text-[11px] uppercase tracking-[0.12em] text-[#725B2C] font-semibold">
              Signed in email
            </p>
            <p className="text-sm font-medium text-[#263B32] break-all">
              {signedInEmail || 'Verified Account'}
            </p>
          </div>

          <button
            type="button"
            disabled={verifying || Boolean(configError)}
            onClick={() => void verifyWithServer()}
            className="w-full min-h-[46px] rounded-lg bg-[#263B32] text-[#F8F5EF] text-sm font-semibold hover:bg-[#10251D] transition-colors disabled:opacity-55"
          >
            {verifying ? 'Verifying Admin Email...' : 'Continue to Admin Panel'}
          </button>

          <button
            type="button"
            disabled={verifying}
            onClick={() => void handleSwitchAccount()}
            className="w-full min-h-[42px] rounded-lg border border-[#E8DDCC] bg-white text-xs font-semibold text-[#57534E] hover:text-[#263B32] hover:border-[#B69A65] transition-colors inline-flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            Use Another Email
          </button>
        </div>
      ) : (
        <Link
          to="/sign-in?redirect=/admin/login"
          className="w-full min-h-[46px] rounded-lg bg-[#263B32] text-[#F8F5EF] text-sm font-semibold hover:bg-[#10251D] transition-colors inline-flex items-center justify-center"
        >
          Sign In with Admin Email
        </Link>
      )}
    </div>
  );
}

export function AdminLoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const skipAutoCheck = searchParams.get('logged_out') === '1';

  const [checking, setChecking] = useState(true);
  const [configError, setConfigError] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await adminFetch<AdminAuthStatus>(
        '/api/admin/auth/status',
        {},
        { suppressUnauthorizedRedirect: true }
      );
      if (!active) return;
      if (res.ok && res.data) {
        if (res.data.authenticated && !skipAutoCheck) {
          navigate('/admin', { replace: true });
          return;
        }
        if (res.data.configError) {
          setConfigError(res.data.configError);
        }
      } else if (res.error) {
        setConfigError(res.error);
      }
      setChecking(false);
    })();
    return () => {
      active = false;
    };
  }, [navigate, skipAutoCheck]);

  return (
    <div className="min-h-screen bg-[#F8F5EF] flex flex-col justify-between">
      <SeoHead
        title="Admin Sign In — Ash & Treasures"
        description="Private administrator workspace for Ash & Treasures."
        noIndex
      />

      <div className="px-4 sm:px-6 pt-5">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 min-h-[44px] text-xs font-medium text-[#57534E] hover:text-[#263B32] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Storefront
        </Link>
      </div>

      <div className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md bg-white border border-[#E8DDCC] rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="text-center space-y-2">
            <p className="font-brand text-2xl text-[#263B32] tracking-[0.03em]">
              Ash &amp; Treasures
            </p>
            <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#725B2C]">
              <Lock className="w-3.5 h-3.5" />
              <span>Private Admin Sign In</span>
            </div>
            <h1 className="font-serif text-2xl font-medium text-[#263B32] [text-wrap:balance]">
              Welcome back
            </h1>
            <p className="text-xs text-[#57534E] leading-relaxed">
              Sign in with your verified administrator email (via Google, Apple, or Email) to manage the storefront.
            </p>
          </div>

          {checking ? (
            <div className="py-10 flex flex-col items-center justify-center gap-3">
              <div className="w-7 h-7 rounded-full border-2 border-[#E8DDCC] border-t-[#263B32] animate-spin" />
              <p className="text-xs text-[#57534E]">Checking workspace access...</p>
            </div>
          ) : IS_CLERK_CONFIGURED ? (
            <ClerkAdminSignInPanel
              configError={configError}
              skipAutoCheck={skipAutoCheck}
              onSuccess={() => navigate('/admin', { replace: true })}
            />
          ) : (
            <div
              role="alert"
              className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed"
            >
              {configError ||
                'Add VITE_CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY, and ADMIN_EMAIL in your environment variables to enable verified email admin access.'}
            </div>
          )}

          <div className="pt-4 border-t border-[#E8DDCC] text-[11px] text-[#57534E] text-center leading-relaxed">
            Access is restricted to your authorized administrator email verified through Clerk.
          </div>
        </div>
      </div>

      <footer className="py-5 text-center text-[11px] text-[#57534E]">
        &copy; {new Date().getFullYear()} Ash &amp; Treasures Atelier · Restricted Access
      </footer>
    </div>
  );
}
