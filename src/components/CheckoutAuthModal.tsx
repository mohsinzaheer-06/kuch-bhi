import { useCallback, useState, type FormEvent } from 'react';
import { SignIn, SignUp } from '@clerk/react';
import { Eye, EyeOff, Lock, ShoppingBag, X } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { formatPKR, useStore } from '../context/StoreContext';
import {
  ASH_CLERK_AUTH_APPEARANCE,
  IS_CLERK_CONFIGURED,
  sanitizeRedirectPath,
} from '../config/clerk';
import { useDialogBehavior } from '../hooks/useDialogBehavior';

export function CheckoutAuthModal() {
  const {
    checkoutAuthPromptOpen,
    setCheckoutAuthPromptOpen,
    checkoutRedirectTarget,
    cartCount,
    subtotal,
    login,
    register,
  } = useStore();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const closeModal = useCallback(() => {
    setCheckoutAuthPromptOpen(false);
    setError('');
  }, [setCheckoutAuthPromptOpen]);

  useDialogBehavior(checkoutAuthPromptOpen, closeModal);

  const safeTarget = sanitizeRedirectPath(checkoutRedirectTarget, '/checkout');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'register' && !consentAccepted) {
      setError('Please accept the Terms & Conditions and Privacy Policy to create an account.');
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

    setCheckoutAuthPromptOpen(false);
    setPassword('');
    navigate(safeTarget);
  };

  return (
    <AnimatePresence>
      {checkoutAuthPromptOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeModal}
            className="fixed inset-0 bg-[#10251D]/55 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.2 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="checkout-auth-heading"
            className="relative z-10 w-full max-w-md bg-white rounded-2xl border border-[#E8DDCC] p-5 sm:p-7 boutique-shadow space-y-4 max-h-[92dvh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={closeModal}
              aria-label="Close checkout sign-in prompt"
              className="absolute top-3 right-3 z-20 w-11 h-11 flex items-center justify-center rounded-lg text-[#57534E] hover:bg-[#FCF9F3] hover:text-[#263B32]"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-start gap-3.5 pr-8">
              <div className="w-11 h-11 rounded-xl bg-[#FCF9F3] border border-[#E8DDCC] flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-[#B69A65]" />
              </div>
              <div>
                <p className="text-[11px] font-semibold tracking-[0.1em] uppercase text-[#725B2C]">
                  Account Required
                </p>
                <h2
                  id="checkout-auth-heading"
                  className="font-serif text-xl sm:text-2xl font-medium text-[#263B32] mt-0.5 leading-tight"
                >
                  Continue to Checkout
                </h2>
              </div>
            </div>

            <p className="text-sm text-[#57534E] leading-relaxed">
              Sign in or create an account to continue with your order.
            </p>

            {cartCount > 0 && (
              <div className="flex items-center gap-3 p-3 rounded-xl bg-[#FCF9F3] border border-[#E8DDCC]">
                <div className="w-10 h-10 rounded-lg bg-white border border-[#E8DDCC] flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-4 h-4 text-[#263B32]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[#263B32] tabular-nums">
                    {cartCount} {cartCount === 1 ? 'item' : 'items'} reserved · {formatPKR(subtotal)}
                  </div>
                  <div className="text-[11px] text-[#57534E]">
                    Your selected pieces, quantities, and variants will be restored automatically.
                  </div>
                </div>
              </div>
            )}

            {/* Mode Switch */}
            <div className="grid grid-cols-2 p-1 bg-[#F8F5EF] border border-[#E8DDCC] rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`min-h-[38px] py-1.5 text-xs font-semibold rounded-md transition-colors ${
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
                className={`min-h-[38px] py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  mode === 'register'
                    ? 'bg-[#263B32] text-white'
                    : 'text-[#57534E] hover:text-[#263B32]'
                }`}
              >
                Create Account
              </button>
            </div>

            {IS_CLERK_CONFIGURED ? (
              <div className="space-y-3">
                <div className="flex justify-center">
                  {mode === 'login' ? (
                    <SignIn
                      routing="hash"
                      forceRedirectUrl={safeTarget}
                      fallbackRedirectUrl={safeTarget}
                      signUpUrl={`/sign-up?redirect=${encodeURIComponent(safeTarget)}&reason=checkout`}
                      appearance={{
                        ...ASH_CLERK_AUTH_APPEARANCE,
                        elements: {
                          ...ASH_CLERK_AUTH_APPEARANCE?.elements,
                          card: 'w-full max-w-full bg-transparent border-0 shadow-none p-0',
                        },
                      }}
                    />
                  ) : (
                    <SignUp
                      routing="hash"
                      forceRedirectUrl={safeTarget}
                      fallbackRedirectUrl={safeTarget}
                      signInUrl={`/sign-in?redirect=${encodeURIComponent(safeTarget)}&reason=checkout`}
                      appearance={{
                        ...ASH_CLERK_AUTH_APPEARANCE,
                        elements: {
                          ...ASH_CLERK_AUTH_APPEARANCE?.elements,
                          card: 'w-full max-w-full bg-transparent border-0 shadow-none p-0',
                        },
                      }}
                    />
                  )}
                </div>
                <div className="pt-2 border-t border-[#E8DDCC] text-center">
                  <Link
                    to={`/${mode === 'login' ? 'sign-in' : 'sign-up'}?redirect=${encodeURIComponent(safeTarget)}&reason=checkout`}
                    onClick={closeModal}
                    className="text-xs text-[#57534E] hover:text-[#263B32] underline underline-offset-4"
                  >
                    Open full sign-in page instead
                  </Link>
                </div>
              </div>
            ) : (
              <>
                <div className="p-3 rounded-xl bg-[#FCF9F3] border border-[#E8DDCC] text-[11px] text-[#57534E] leading-relaxed">
                  Google and Apple sign-in via Clerk will activate automatically once Clerk keys
                  are configured.
                </div>
                <form onSubmit={handleSubmit} className="space-y-3.5">
                  {mode === 'register' && (
                    <>
                      <div>
                        <label
                          htmlFor="checkout-auth-name"
                          className="block text-xs font-semibold text-[#263B32] mb-1"
                        >
                          Full Name *
                        </label>
                        <input
                          id="checkout-auth-name"
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="e.g. Ayesha Siddiqui"
                          className="w-full h-11 px-3.5 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-base sm:text-sm focus:outline-none focus:border-[#B69A65]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="checkout-auth-phone"
                          className="block text-xs font-semibold text-[#263B32] mb-1"
                        >
                          Phone / WhatsApp Number
                        </label>
                        <input
                          id="checkout-auth-phone"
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
                    <label
                      htmlFor="checkout-auth-email"
                      className="block text-xs font-semibold text-[#263B32] mb-1"
                    >
                      Email Address *
                    </label>
                    <input
                      id="checkout-auth-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full h-11 px-3.5 rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-base sm:text-sm focus:outline-none focus:border-[#B69A65]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="checkout-auth-password"
                      className="block text-xs font-semibold text-[#263B32] mb-1"
                    >
                      Password *
                    </label>
                    <div className="relative">
                      <input
                        id="checkout-auth-password"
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
                    <div className="p-3.5 rounded-xl bg-[#FCF9F3] border border-[#E8DDCC] space-y-2.5">
                      <label className="flex items-start gap-2.5 text-xs text-[#57534E] leading-relaxed cursor-pointer">
                        <input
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
                          . <span className="text-[#93000a] font-semibold">*</span>
                        </span>
                      </label>
                      <label className="flex items-start gap-2.5 pt-2 border-t border-[#E8DDCC]/70 text-xs text-[#57534E] leading-relaxed cursor-pointer">
                        <input
                          type="checkbox"
                          checked={marketingOptIn}
                          onChange={(e) => setMarketingOptIn(e.target.checked)}
                          className="mt-0.5 accent-[#263B32] w-4 h-4 shrink-0"
                        />
                        <span>Receive updates on new arrivals and private offers (optional).</span>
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
                    className="w-full h-11 rounded-lg bg-[#263B32] text-white text-sm font-semibold hover:bg-[#10251D] disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
                  >
                    <Lock className="w-4 h-4 text-[#B69A65]" />
                    {submitting
                      ? mode === 'login'
                        ? 'Signing In...'
                        : 'Creating Account...'
                      : mode === 'login'
                      ? 'Sign In & Continue to Checkout'
                      : 'Create Account & Checkout'}
                  </button>
                </form>

                <div className="pt-2 border-t border-[#E8DDCC] text-center">
                  <Link
                    to={`/login?mode=${mode}&redirect=${encodeURIComponent(safeTarget)}&reason=checkout`}
                    onClick={closeModal}
                    className="text-xs text-[#57534E] hover:text-[#263B32] underline underline-offset-4"
                  >
                    Open full sign-in page instead
                  </Link>
                </div>
              </>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
