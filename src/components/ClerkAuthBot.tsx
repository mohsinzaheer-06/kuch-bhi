import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Show,
  SignOutButton,
} from '@clerk/react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  ChevronRight,
  HelpCircle,
  Lock,
  LogOut,
  Package,
  ShieldCheck,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import {
  CHECKOUT_REDIRECT_STORAGE_KEY,
  IS_CLERK_CONFIGURED,
  isApplePrivateRelayEmail,
} from '../config/clerk';
import { formatPKR, useStore } from '../context/StoreContext';

const AUTH_FAQ = [
  {
    id: 'cart',
    q: 'Will my shopping bag stay saved?',
    a: 'Yes. Every piece, quantity, and selected size or finish stays preserved when you sign in or create an account and returns you to checkout.',
  },
  {
    id: 'apple',
    q: 'Can I use Apple Private Relay?',
    a: 'Yes. Apple private relay emails and optional names are fully supported — we only ask for shipping details during checkout.',
  },
  {
    id: 'orders',
    q: 'Where can I track my orders?',
    a: 'Sign in and open Order History from your account menu to view verified receipts and delivery statuses.',
  },
  {
    id: 'password',
    q: 'Forgot your password?',
    a: 'Choose Sign In and select "Forgot password?" inside Clerk to receive a secure recovery code.',
  },
];

/**
 * Compact floating Clerk Authentication Assistant ("Clerk Bot") on the bottom-left
 * (symmetric with the shopping assistant on the bottom-right). Powered exclusively by
 * real Clerk session state with zero simulated/mock auth or custom OAuth flows.
 */
export function ClerkAuthBot() {
  const { user, clerkEnabled, cartCount, subtotal, openUserProfile, requestCheckout } = useStore();
  const location = useLocation();
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [activeFaq, setActiveFaq] = useState<string | null>(null);

  const isAuthPage =
    location.pathname.startsWith('/sign-in') ||
    location.pathname.startsWith('/sign-up') ||
    location.pathname === '/login';
  if (isAuthPage) return null;

  const rememberCheckoutRedirect = () => {
    try {
      if (cartCount > 0) {
        sessionStorage.setItem(CHECKOUT_REDIRECT_STORAGE_KEY, '/checkout');
      } else {
        sessionStorage.removeItem(CHECKOUT_REDIRECT_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
    setOpen(false);
  };

  return (
    <div className="fixed bottom-4 left-4 z-40 print:hidden">
      <AnimatePresence>
        {open && (
          <motion.section
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            role="dialog"
            aria-label="Account & Sign-In Assistant"
            className="mb-3 w-[min(calc(100vw-2rem),21rem)] rounded-2xl bg-white border border-[#E8DDCC] boutique-shadow overflow-hidden"
          >
            {/* Header */}
            <div className="bg-[#263B32] text-white px-4 py-3.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-full bg-white/10 border border-[#B69A65]/50 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4 text-[#B69A65]" />
                </div>
                <div className="min-w-0">
                  <p className="font-serif text-base font-medium leading-tight truncate">
                    Account Assistant
                  </p>
                  <p className="text-[11px] text-[#E8DDCC]/90 truncate">
                    {user ? 'Signed in securely' : 'Google, Apple & Email sign-in'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close account assistant"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-white/80 hover:bg-white/10 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 space-y-3.5 max-h-[65dvh] overflow-y-auto">
              {IS_CLERK_CONFIGURED ? (
                <>
                  <Show when="signed-out">
                    <p className="text-xs text-[#57534E] leading-relaxed">
                      Sign in or create an account to save your shopping bag, view order history,
                      and continue smoothly to checkout.
                    </p>

                    {cartCount > 0 && (
                      <div className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#FCF9F3] border border-[#E8DDCC] text-xs text-[#263B32]">
                        <ShoppingBag className="w-4 h-4 text-[#B69A65] shrink-0" />
                        <span className="tabular-nums font-medium">
                          {cartCount} {cartCount === 1 ? 'item' : 'items'} reserved · {formatPKR(subtotal)}
                        </span>
                      </div>
                    )}

                    <div className="space-y-2">
                      <Link
                        to={cartCount > 0 ? '/sign-in?redirect=%2Fcheckout&reason=checkout' : '/sign-in'}
                        onClick={rememberCheckoutRedirect}
                        className="w-full min-h-[42px] px-4 rounded-lg bg-[#263B32] hover:bg-[#10251D] text-white text-xs font-semibold transition-colors flex items-center justify-center gap-2"
                      >
                        <Lock className="w-3.5 h-3.5 text-[#B69A65]" />
                        Sign In (Google, Apple, Email)
                      </Link>
                      <Link
                        to={cartCount > 0 ? '/sign-up?redirect=%2Fcheckout&reason=checkout' : '/sign-up'}
                        onClick={rememberCheckoutRedirect}
                        className="w-full min-h-[42px] px-4 rounded-lg border-[1.5px] border-[#B69A65] text-[#263B32] hover:bg-[#FCF9F3] text-xs font-semibold transition-colors flex items-center justify-center gap-2"
                      >
                        Create New Account
                      </Link>
                    </div>
                  </Show>

                  <Show when="signed-in">
                    <div className="flex items-center gap-3 p-3 rounded-xl bg-[#FCF9F3] border border-[#E8DDCC]">
                      {user?.imageUrl ? (
                        <img
                          src={user.imageUrl}
                          alt={user.fullName || 'Account avatar'}
                          className="w-10 h-10 rounded-full object-cover border border-[#E8DDCC] shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-[#263B32] text-white flex items-center justify-center shrink-0">
                          <User className="w-4 h-4 text-[#B69A65]" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[#263B32] truncate">
                          {user?.fullName || 'Valued Customer'}
                        </p>
                        <p className="text-[11px] text-[#57534E] truncate">
                          {user?.email || 'Authenticated account'}
                          {isApplePrivateRelayEmail(user?.email) ? ' · Private Relay' : ''}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          navigate('/account');
                        }}
                        className="w-full min-h-[38px] px-3 rounded-lg border border-[#E8DDCC] hover:border-[#B69A65] text-xs font-medium text-[#263B32] flex items-center justify-between"
                      >
                        <span className="inline-flex items-center gap-2">
                          <User className="w-3.5 h-3.5 text-[#B69A65]" />
                          My Account &amp; Addresses
                        </span>
                        <ChevronRight className="w-3.5 h-3.5 text-[#57534E]" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          navigate('/account/orders');
                        }}
                        className="w-full min-h-[38px] px-3 rounded-lg border border-[#E8DDCC] hover:border-[#B69A65] text-xs font-medium text-[#263B32] flex items-center justify-between"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Package className="w-3.5 h-3.5 text-[#B69A65]" />
                          Order History
                        </span>
                        <ChevronRight className="w-3.5 h-3.5 text-[#57534E]" />
                      </button>

                      {clerkEnabled && (
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            openUserProfile();
                          }}
                          className="w-full min-h-[38px] px-3 rounded-lg border border-[#E8DDCC] hover:border-[#B69A65] text-xs font-medium text-[#263B32] flex items-center justify-between"
                        >
                          <span className="inline-flex items-center gap-2">
                            <ShieldCheck className="w-3.5 h-3.5 text-[#B69A65]" />
                            Manage Security &amp; Login
                          </span>
                          <ChevronRight className="w-3.5 h-3.5 text-[#57534E]" />
                        </button>
                      )}

                      {cartCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            if (requestCheckout('/checkout')) navigate('/checkout');
                          }}
                          className="w-full min-h-[40px] px-3 rounded-lg bg-[#263B32] hover:bg-[#10251D] text-white text-xs font-semibold flex items-center justify-center gap-2"
                        >
                          <span>Proceed to Checkout ({formatPKR(subtotal)})</span>
                          <ArrowRight className="w-3.5 h-3.5 text-[#B69A65]" />
                        </button>
                      )}

                      <SignOutButton>
                        <button
                          type="button"
                          onClick={() => setOpen(false)}
                          className="w-full min-h-[38px] px-3 rounded-lg text-xs font-medium text-[#93000a] hover:bg-[#ffdad6]/40 flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          Sign Out
                        </button>
                      </SignOutButton>
                    </div>
                  </Show>
                </>
              ) : (
                <div className="space-y-2.5">
                  <p className="text-xs text-[#57534E] leading-relaxed">
                    Sign in to save your shopping bag, view orders, and proceed to checkout.
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to="/login"
                      onClick={() => setOpen(false)}
                      className="min-h-[40px] rounded-lg bg-[#263B32] text-white text-xs font-semibold flex items-center justify-center"
                    >
                      Sign In
                    </Link>
                    <Link
                      to="/login?mode=register"
                      onClick={() => setOpen(false)}
                      className="min-h-[40px] rounded-lg border border-[#B69A65] text-[#263B32] text-xs font-semibold flex items-center justify-center"
                    >
                      Sign Up
                    </Link>
                  </div>
                </div>
              )}

              {/* Quick Auth Help */}
              <div className="pt-2.5 border-t border-[#E8DDCC] space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#725B2C] flex items-center gap-1">
                  <HelpCircle className="w-3 h-3" />
                  Sign-In Help
                </p>
                {AUTH_FAQ.map((item) => {
                  const expanded = activeFaq === item.id;
                  return (
                    <div
                      key={item.id}
                      className="rounded-lg border border-[#E8DDCC]/80 bg-[#FCF9F3]/70"
                    >
                      <button
                        type="button"
                        onClick={() => setActiveFaq(expanded ? null : item.id)}
                        className="w-full px-2.5 py-2 text-left text-[11px] font-medium text-[#263B32] flex items-center justify-between gap-2"
                      >
                        <span>{item.q}</span>
                        <ChevronRight
                          className={`w-3.5 h-3.5 text-[#725B2C] shrink-0 transition-transform ${
                            expanded ? 'rotate-90' : ''
                          }`}
                        />
                      </button>
                      {expanded && (
                        <p className="px-2.5 pb-2.5 text-[11px] text-[#57534E] leading-relaxed">
                          {item.a}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Launcher Button */}
      <button
        type="button"
        onClick={() => setOpen((s) => !s)}
        aria-expanded={open}
        aria-label={user ? 'Open account assistant' : 'Sign in or create account'}
        className="h-11 px-3.5 rounded-full bg-[#263B32] hover:bg-[#10251D] text-white border border-[#B69A65]/60 shadow-lg flex items-center gap-2 text-xs font-semibold transition-colors cursor-pointer"
      >
        {user?.imageUrl ? (
          <img
            src={user.imageUrl}
            alt=""
            className="w-6 h-6 rounded-full object-cover border border-[#B69A65]/70"
          />
        ) : (
          <Lock className="w-3.5 h-3.5 text-[#B69A65]" />
        )}
        <span className="hidden sm:inline">
          {user ? (user.fullName ? user.fullName.split(' ')[0] : 'Account') : 'Account & Auth'}
        </span>
      </button>
    </div>
  );
}
