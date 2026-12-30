import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { SignIn, SignUp, useAuth } from '@clerk/react';
import { Eye, EyeOff, Lock, ShoppingBag, Sparkles, UserCheck } from 'lucide-react';
import { formatPKR, useStore } from '../context/StoreContext';
import {
  ASH_CLERK_AUTH_APPEARANCE,
  CHECKOUT_REDIRECT_STORAGE_KEY,
  IS_CLERK_CONFIGURED,
  sanitizeRedirectPath,
} from '../config/clerk';
import { SeoHead } from '../components/SeoHead';

function ClerkAuthCard({
  mode,
  redirect,
  isCheckoutRedirect,
}: {
  mode: 'login' | 'register';
  redirect: string;
  isCheckoutRedirect: boolean;
}) {
  const { isLoaded, isSignedIn } = useAuth();

  if (!isLoaded || isSignedIn) {
    return (
      <div className="w-full max-w-[26rem] min-h-[340px] bg-white border border-[#E8DDCC] rounded-2xl flex flex-col items-center justify-center gap-3 p-8">
        <div className="w-7 h-7 rounded-full border-2 border-[#E8DDCC] border-t-[#263B32] animate-spin" />
        <p className="text-xs font-medium text-[#57534E]">
          {isSignedIn ? 'Signing you in...' : 'Loading secure sign-in...'}
        </p>
      </div>
    );
  }

  const querySuffix = `?redirect=${encodeURIComponent(redirect)}${isCheckoutRedirect ? '&reason=checkout' : ''}`;

  return mode === 'login' ? (
    <SignIn
      key="clerk-sign-in"
      routing="path"
      path="/sign-in"
      signUpUrl={`/sign-up${querySuffix}`}
      fallbackRedirectUrl={redirect}
      appearance={ASH_CLERK_AUTH_APPEARANCE}
    />
  ) : (
    <SignUp
      key="clerk-sign-up"
      routing="path"
      path="/sign-up"
      signInUrl={`/sign-in${querySuffix}`}
      fallbackRedirectUrl={redirect}
      appearance={ASH_CLERK_AUTH_APPEARANCE}
    />
  );
}

export function AuthPage({ defaultMode }: { defaultMode?: 'login' | 'register' }) {
  const { user, login, register, cartCount, subtotal } = useStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const rawRedirect = searchParams.get('redirect');
  const redirect = sanitizeRedirectPath(rawRedirect, '/');
  const isCheckoutRedirect =
    searchParams.get('reason') === 'checkout' || redirect.startsWith('/checkout');

  const initialMode: 'login' | 'register' =
    defaultMode || (searchParams.get('mode') === 'register' ? 'register' : 'login');

  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (defaultMode) setMode(defaultMode);
  }, [defaultMode]);

  useEffect(() => {
    if (isCheckoutRedirect) {
      try {
        sessionStorage.setItem(CHECKOUT_REDIRECT_STORAGE_KEY, redirect);
      } catch {
        // ignore storage errors
      }
    }
  }, [isCheckoutRedirect, redirect]);

  useEffect(() => {
    if (location.pathname.includes('sso-callback')) return;
    if (!user) return;
    try {
      // Clear stale checkout redirect when AuthPage already handles the redirect target
      if (sessionStorage.getItem(CHECKOUT_REDIRECT_STORAGE_KEY)) {
        return;
      }
    } catch {
      // ignore storage errors
    }
    navigate(redirect, { replace: true });
  }, [user, navigate, redirect, location.pathname]);

  // Official Clerk prebuilt authentication interface (Google, Apple, Email/Password, Verification, Recovery)
  if (IS_CLERK_CONFIGURED) {
    if (location.pathname === '/login') {
      const targetBase = searchParams.get('mode') === 'register' ? '/sign-up' : '/sign-in';
      const qs = new URLSearchParams();
      if (searchParams.get('redirect')) qs.set('redirect', redirect);
      if (isCheckoutRedirect) qs.set('reason', 'checkout');
      const searchStr = qs.toString() ? `?${qs.toString()}` : '';
      return <Navigate to={`${targetBase}${searchStr}`} replace />;
    }

    return (
      <div className="section-py-compact px-4">
        <SeoHead
          title={
            mode === 'login' ? 'Sign In — Ash & Treasures' : 'Create Account — Ash & Treasures'
          }
          description="Sign in with Google, Apple, or email to continue securely with Ash & Treasures."
          noIndex
        />

        <div className="max-w-md mx-auto space-y-4">
          {isCheckoutRedirect && (
            <div className="p-4 rounded-2xl bg-[#FCF9F3] border border-[#B69A65]/60 text-xs text-[#263B32] space-y-2">
              <div className="flex items-start gap-2.5 font-medium">
                <Lock className="w-4 h-4 text-[#B69A65] shrink-0 mt-0.5" />
                <span>Sign in or create an account to continue with your order.</span>
              </div>
              {cartCount > 0 && (
                <div className="flex items-center gap-2 pt-2 border-t border-[#E8DDCC] text-[#57534E]">
                  <ShoppingBag className="w-3.5 h-3.5 text-[#263B32] shrink-0" />
                  <span className="tabular-nums">
                    {cartCount} {cartCount === 1 ? 'item' : 'items'} preserved ({formatPKR(subtotal)}) — restored automatically after sign-in.
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 p-1 bg-white border border-[#E8DDCC] rounded-xl">
            <button
              type="button"
              onClick={() => navigate(`/sign-in?redirect=${encodeURIComponent(redirect)}${isCheckoutRedirect ? '&reason=checkout' : ''}`)}
              className={`min-h-[42px] py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'login'
                  ? 'bg-[#263B32] text-white'
                  : 'text-[#57534E] hover:text-[#263B32]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => navigate(`/sign-up?redirect=${encodeURIComponent(redirect)}${isCheckoutRedirect ? '&reason=checkout' : ''}`)}
              className={`min-h-[42px] py-2 text-xs font-semibold rounded-lg transition-colors ${
                mode === 'register'
                  ? 'bg-[#263B32] text-white'
                  : 'text-[#57534E] hover:text-[#263B32]'
              }`}
            >
              Create Account
            </button>
          </div>

          <div className="flex justify-center">
            <ClerkAuthCard
              mode={mode}
              redirect={redirect}
              isCheckoutRedirect={isCheckoutRedirect}
            />
          </div>

          <p className="text-center text-xs text-[#57534E] pt-1">
            Want to keep browsing first?{' '}
            <Link to="/shop" className="text-[#263B32] font-semibold underline underline-offset-4">
              Continue shopping
            </Link>
          </p>
        </div>
      </div>
    );
  }

  // Fallback when Clerk publishable key is not yet configured in this environment
  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'register' && !consentAccepted) {
      setError('Please accept our Terms & Conditions and Privacy Policy to create an account.');
      return;
    }

    setSubmitting(true);

    const res =
      mode === 'login'
        ? await login(email, password)
        : await register({
            fullName,
            email,
            phone,
            password,
            consentAccepted,
            marketingOptIn,
          });

    setSubmitting(false);
    if (!res.ok) {
      setError(res.error || 'Authentication failed.');
      return;
    }
    navigate(redirect, { replace: true });
  };

  const fillDemoCredentials = () => {
    setMode('login');
    setEmail('ayesha@example.pk');
    setPassword('Treasure2026!');
    setError('');
  };

  return (
    <div className="section-py-compact px-4">
      <SeoHead
        title={mode === 'login' ? 'Sign In — Ash & Treasures' : 'Create Account — Ash & Treasures'}
        description="Sign in to your Ash & Treasures account to save your shopping bag, delivery addresses, and preferred payment methods."
        noIndex
      />

      <div className="max-w-md mx-auto bg-white border border-[#E8DDCC] rounded-2xl p-5 sm:p-8 space-y-5 sm:space-y-6 boutique-shadow">
        <div className="text-center space-y-1.5">
          <p className="text-xs font-semibold tracking-[0.1em] uppercase text-[#725B2C]">
            Ash &amp; Treasures Client Account
          </p>
          <h1 className="fluid-section-title font-medium text-[#263B32]">
            {mode === 'login' ? 'Welcome Back' : 'Create Your Account'}
          </h1>
          <p className="text-xs text-[#57534E]">
            Keep your shopping bag synced, save delivery addresses, and store preferred payment
            methods for effortless checkout.
          </p>
        </div>

        {isCheckoutRedirect && (
          <div className="p-3.5 rounded-xl bg-[#FCF9F3] border border-[#B69A65]/60 text-xs text-[#263B32] font-medium flex items-start gap-2.5">
            <Lock className="w-4 h-4 text-[#B69A65] shrink-0 mt-0.5" />
            <span>
              Sign in or create an account to continue with your order. Your shopping bag,
              quantities, and selected variants will be preserved automatically.
            </span>
          </div>
        )}

        <div className="p-3 rounded-xl bg-[#FCF9F3] border border-[#E8DDCC] text-[11px] text-[#57534E] leading-relaxed">
          Google and Apple social sign-in via Clerk will appear automatically once your Clerk
          publishable key and server-side secret key are configured in the environment.
        </div>

        {/* Mode Toggle */}
        <div className="grid grid-cols-2 p-1 bg-[#F8F5EF] border border-[#E8DDCC] rounded-lg">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`min-h-[40px] py-2 text-xs font-semibold rounded-md transition-colors ${
              mode === 'login'
                ? 'bg-[#263B32] text-white'
                : 'text-[#57534E] hover:text-[#263B32]'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`min-h-[40px] py-2 text-xs font-semibold rounded-md transition-colors ${
              mode === 'register'
                ? 'bg-[#263B32] text-white'
                : 'text-[#57534E] hover:text-[#263B32]'
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label htmlFor="auth-name" className="block text-xs font-semibold text-[#263B32] mb-1.5">
                  Full Name *
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. Ayesha Siddiqui"
                  className="w-full h-11 px-3.5 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-base sm:text-sm focus:outline-none focus:border-[#B69A65]"
                />
              </div>

              <div>
                <label htmlFor="auth-phone" className="block text-xs font-semibold text-[#263B32] mb-1.5">
                  Phone / WhatsApp Number
                </label>
                <input
                  id="auth-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="03XX-XXXXXXX"
                  className="w-full h-11 px-3.5 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-base sm:text-sm focus:outline-none focus:border-[#B69A65]"
                />
              </div>
            </>
          )}

          <div>
            <label htmlFor="auth-email" className="block text-xs font-semibold text-[#263B32] mb-1.5">
              Email Address *
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full h-11 px-3.5 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-base sm:text-sm focus:outline-none focus:border-[#B69A65]"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-semibold text-[#263B32] mb-1.5">
              Password *
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full h-11 pl-3.5 pr-11 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-base sm:text-sm focus:outline-none focus:border-[#B69A65]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="w-11 h-11 flex items-center justify-center absolute right-0 top-1/2 -translate-y-1/2 text-[#57534E] hover:text-[#263B32]"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {mode === 'register' && (
            <div className="p-4 rounded-xl bg-[#FCF9F3] border border-[#E8DDCC] space-y-3.5">
              <label className="flex items-start gap-2.5 text-xs text-[#57534E] leading-relaxed cursor-pointer">
                <input
                  id="auth-consent"
                  type="checkbox"
                  required
                  checked={consentAccepted}
                  onChange={(e) => {
                    setConsentAccepted(e.target.checked);
                    if (e.target.checked && error) setError('');
                  }}
                  className="mt-0.5 accent-[#263B32] w-4 h-4 shrink-0"
                />
                <span>
                  I accept the{' '}
                  <Link
                    to="/terms"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#263B32] font-semibold underline underline-offset-2"
                  >
                    Terms &amp; Conditions
                  </Link>{' '}
                  and{' '}
                  <Link
                    to="/privacy-policy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#263B32] font-semibold underline underline-offset-2"
                  >
                    Privacy Policy
                  </Link>
                  , which serves as my consent to create and maintain my Ash &amp; Treasures account.{' '}
                  <span className="text-[#93000a] font-semibold">*</span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 pt-3 border-t border-[#E8DDCC]/80 text-xs text-[#57534E] leading-relaxed cursor-pointer">
                <input
                  id="auth-marketing-opt-in"
                  type="checkbox"
                  checked={marketingOptIn}
                  onChange={(e) => setMarketingOptIn(e.target.checked)}
                  className="mt-0.5 accent-[#263B32] w-4 h-4 shrink-0"
                />
                <span>
                  I agree to receive marketing emails and messages regarding latest product listings
                  and discount offers.
                </span>
              </label>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-[#ffdad6] text-[#93000a] text-xs font-medium">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || (mode === 'register' && !consentAccepted)}
            className="w-full h-12 rounded-lg bg-[#263B32] text-white text-sm font-semibold hover:bg-[#10251D] disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
          >
            <Lock className="w-4 h-4 text-[#B69A65]" />
            {submitting
              ? mode === 'login'
                ? 'Signing In...'
                : 'Creating Account...'
              : mode === 'login'
              ? 'Sign In & Sync Bag'
              : 'Create Account'}
          </button>
        </form>

        {/* Demo Account Convenience Box */}
        <div className="pt-4 border-t border-[#E8DDCC] space-y-2.5">
          <div className="flex flex-col min-[360px]:flex-row items-start min-[360px]:items-center justify-between gap-3 bg-[#FCF9F3] border border-[#E8DDCC] rounded-xl p-3.5">
            <div className="text-xs text-[#57534E] min-w-0">
              <div className="font-semibold text-[#263B32] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#B69A65] shrink-0" />
                Demo Customer Account
              </div>
              <div className="mt-0.5 break-all">ayesha@example.pk · Saved address &amp; JazzCash</div>
            </div>
            <button
              type="button"
              onClick={fillDemoCredentials}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#B69A65] text-xs font-semibold text-[#263B32] hover:bg-[#E8DDCC]/40 whitespace-nowrap shrink-0 inline-flex items-center gap-1 self-end min-[360px]:self-auto"
            >
              <UserCheck className="w-3.5 h-3.5" />
              Use Demo
            </button>
          </div>
          <p className="text-center text-xs text-[#57534E]">
            Want to keep browsing first?{' '}
            <Link to="/shop" className="text-[#263B32] font-semibold underline underline-offset-4">
              Continue shopping
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
