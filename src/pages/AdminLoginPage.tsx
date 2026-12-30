import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { SeoHead } from '../components/SeoHead';
import { adminFetch } from '../components/admin/adminApi';
import type { AdminAuthStatus } from '../types';

export function AdminLoginPage() {
  const navigate = useNavigate();

  const [checking, setChecking] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [authMode, setAuthMode] = useState<'env' | 'claimed' | 'unconfigured'>('env');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [configError, setConfigError] = useState('');
  const [cooldown, setCooldown] = useState(0);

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
        if (res.data.authenticated) {
          navigate('/admin', { replace: true });
          return;
        }
        setNeedsSetup(res.data.needsSetup);
        setAuthMode(res.data.authMode);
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
  }, [navigate]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError('Please enter both your email address and password.');
      return;
    }

    if (needsSetup) {
      if (password.length < 10) {
        setError('Initial administrator password must be at least 10 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    const endpoint = needsSetup ? '/api/admin/auth/setup' : '/api/admin/auth/login';
    const res = await adminFetch<AdminAuthStatus>(
      endpoint,
      {
        method: 'POST',
        body: JSON.stringify({ email: cleanEmail, password }),
      },
      { suppressUnauthorizedRedirect: true }
    );
    setSubmitting(false);

    if (!res.ok) {
      if (res.needsSetup) {
        setNeedsSetup(true);
      }
      if (res.retryAfterSeconds && res.retryAfterSeconds > 0) {
        setCooldown(res.retryAfterSeconds);
      }
      setError(res.error || 'Unable to sign in. Please verify your credentials.');
      return;
    }

    navigate('/admin', { replace: true });
  };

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
              {needsSetup ? <ShieldCheck className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              <span>{needsSetup ? 'One-Time Admin Setup' : 'Private Admin Sign In'}</span>
            </div>
            <h1 className="font-serif text-2xl font-medium text-[#263B32] [text-wrap:balance]">
              {needsSetup ? 'Create Owner Credentials' : 'Welcome back'}
            </h1>
            <p className="text-xs text-[#57534E] leading-relaxed">
              {needsSetup
                ? 'No admin credentials are set in the environment yet. Register the primary owner email and password once to lock access.'
                : 'Sign in with your administrator email and password to manage the storefront.'}
            </p>
          </div>

          {checking ? (
            <div className="py-10 flex flex-col items-center justify-center gap-3">
              <div className="w-7 h-7 rounded-full border-2 border-[#E8DDCC] border-t-[#263B32] animate-spin" />
              <p className="text-xs text-[#57534E]">Checking workspace access...</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor="admin-email"
                  className="block text-xs font-semibold text-[#263B32] mb-1.5"
                >
                  Administrator Email
                </label>
                <input
                  id="admin-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@yourdomain.com"
                  className="w-full h-11 px-3.5 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-base sm:text-sm text-[#252525] focus:outline-none focus:border-[#B69A65]"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-password"
                  className="block text-xs font-semibold text-[#263B32] mb-1.5"
                >
                  {needsSetup ? 'New Password (min. 10 characters)' : 'Password'}
                </label>
                <div className="relative">
                  <input
                    id="admin-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={needsSetup ? 'new-password' : 'current-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full h-11 pl-3.5 pr-11 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-base sm:text-sm text-[#252525] focus:outline-none focus:border-[#B69A65]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-0 top-0 h-11 w-11 flex items-center justify-center text-[#57534E] hover:text-[#263B32]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {needsSetup && (
                <div>
                  <label
                    htmlFor="admin-password-confirm"
                    className="block text-xs font-semibold text-[#263B32] mb-1.5"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="admin-password-confirm"
                    name="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full h-11 px-3.5 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-base sm:text-sm text-[#252525] focus:outline-none focus:border-[#B69A65]"
                  />
                </div>
              )}

              {configError && !error && (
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

              {cooldown > 0 && (
                <p className="text-xs text-amber-800 text-center tabular-nums">
                  Please wait {cooldown}s before trying again.
                </p>
              )}

              <button
                type="submit"
                disabled={submitting || cooldown > 0}
                className="w-full min-h-[46px] rounded-lg bg-[#263B32] text-[#F8F5EF] text-sm font-semibold hover:bg-[#10251D] transition-colors disabled:opacity-55"
              >
                {submitting
                  ? needsSetup
                    ? 'Securing Account...'
                    : 'Signing In...'
                  : needsSetup
                  ? 'Set Up & Sign In'
                  : 'Sign In to Admin Panel'}
              </button>
            </form>
          )}

          <div className="pt-4 border-t border-[#E8DDCC] text-[11px] text-[#57534E] text-center leading-relaxed">
            {authMode === 'env'
              ? 'Protected by environment-configured credentials, bcrypt password verification, and signed HTTP-only sessions.'
              : needsSetup
              ? 'Once claimed, this setup form locks permanently. Environment variables always take precedence.'
              : 'Protected by salted bcrypt hashing, login rate limiting, and signed HTTP-only sessions.'}
          </div>
        </div>
      </div>

      <footer className="py-5 text-center text-[11px] text-[#57534E]">
        &copy; {new Date().getFullYear()} Ash &amp; Treasures Atelier · Restricted Access
      </footer>
    </div>
  );
}
