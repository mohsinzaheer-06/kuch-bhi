import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Show,
  UserButton,
} from '@clerk/react';
import { Heart, Menu, Package, Search, ShoppingBag, User, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { ASH_CLERK_APPEARANCE } from '../config/clerk';
import { useStore } from '../context/StoreContext';
import { useDialogBehavior } from '../hooks/useDialogBehavior';

const ANNOUNCEMENTS = [
  'Get up to 50% off on PayPak cards at checkout · Code: PAYPAK50',
  'Nationwide Free Shipping on Orders Above Rs. 5,000',
  'Shop Authentic Gemstone Jewellery',
  'Buy with Confidence – 14 Days Return & Exchange Policy',
];

const NAV_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/shop', label: 'Shop' },
  { to: '/jewellery', label: 'Jewellery' },
  { to: '/mens-collection', label: "Men's Collection" },
  { to: '/womens-collection', label: "Women's Collection" },
  { to: '/stone-art', label: 'Stone Art' },
  { to: '/about', label: 'About Us' },
  { to: '/contact', label: 'Contact' },
];

export function Header() {
  const { cartCount, wishlist, setCartOpen, setSearchOpen, user, clerkEnabled, storeContent } = useStore();
  const navigate = useNavigate();
  const location = useLocation();
  const isOnAuthRoute =
    location.pathname.startsWith('/sign-in') ||
    location.pathname.startsWith('/sign-up') ||
    location.pathname === '/login' ||
    location.pathname.startsWith('/sso-callback');
  const authRedirectParam =
    !isOnAuthRoute && location.pathname !== '/'
      ? `?redirect=${encodeURIComponent(location.pathname + location.search)}`
      : '';
  const signInHref = clerkEnabled ? `/sign-in${authRedirectParam}` : `/login${authRedirectParam}`;
  const signUpHref = clerkEnabled
    ? `/sign-up${authRedirectParam}`
    : `/login?mode=register${authRedirectParam ? `&${authRedirectParam.slice(1)}` : ''}`;
  const announcements =
    storeContent?.announcements && storeContent.announcements.length > 0
      ? storeContent.announcements
      : ANNOUNCEMENTS;
  const [announcementIdx, setAnnouncementIdx] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const closeMobileMenu = useCallback(() => setMobileMenuOpen(false), []);
  useDialogBehavior(mobileMenuOpen, closeMobileMenu);

  useEffect(() => {
    setAnnouncementIdx((prev) => (prev >= announcements.length ? 0 : prev));
  }, [announcements.length]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setAnnouncementIdx((prev) => (prev + 1) % announcements.length);
    }, 4500);
    return () => window.clearInterval(timer);
  }, [announcements.length]);

  return (
    <>
      {/* Top Announcement Bar — fluid height so copy wraps cleanly on narrow phones */}
      <div className="bg-[#263B32] text-white min-h-7 py-1.5 px-3 sm:px-6 flex items-center justify-center text-[11px] sm:text-xs tracking-wide">
        <AnimatePresence mode="wait">
          <motion.p
            key={announcementIdx}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            className="text-center text-white leading-snug font-medium max-w-3xl text-balance"
          >
            {announcements[announcementIdx % announcements.length]}
          </motion.p>
        </AnimatePresence>
      </div>

      {/* Sticky Navigation Header */}
      <header className="sticky top-0 z-40 border-b border-[#E8DDCC]/80 bg-[#F8F5EF]/95 backdrop-blur-md">
        <div className="container-atelier h-14 sm:h-16 grid grid-cols-[1fr_auto_1fr] lg:flex items-center justify-between gap-1.5 sm:gap-3 lg:gap-4">
          {/* Left: Mobile/Tablet Drawer Trigger | Desktop Brand Wordmark */}
          <div className="flex items-center justify-start min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden w-11 h-11 -ml-2 flex items-center justify-center text-[#263B32] hover:bg-[#E8DDCC]/50 rounded-lg transition-colors shrink-0"
              aria-label="Open menu"
              aria-expanded={mobileMenuOpen}
            >
              <Menu className="w-5 h-5" />
            </button>
            <Link
              to="/"
              className="hidden lg:inline-block font-brand text-lg xl:text-[1.35rem] font-bold tracking-[0.02em] text-[#263B32] whitespace-nowrap shrink-0"
            >
              Ash &amp; Treasures
            </Link>
          </div>

          {/* Center: Mobile & Tablet Brand Wordmark (symmetric 3-col grid guarantees zero overlap) */}
          <Link
            to="/"
            className="lg:hidden justify-self-center font-brand text-[clamp(0.95rem,0.78rem+0.85vw,1.3rem)] font-bold tracking-[0.02em] text-[#263B32] whitespace-nowrap text-center px-1"
          >
            Ash &amp; Treasures
          </Link>

          {/* Center-Left: Desktop Primary Navigation (>= 1024px) */}
          <nav
            aria-label="Main Navigation"
            className="hidden lg:flex items-center justify-center gap-2.5 xl:gap-4 2xl:gap-6 text-[12px] xl:text-[13px] font-medium text-[#252525] min-w-0"
          >
            {NAV_LINKS.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end={link.to === '/'}
                className={({ isActive }) =>
                  `relative py-1.5 whitespace-nowrap shrink-0 transition-colors hover:text-[#263B32] ${
                    isActive
                      ? 'text-[#263B32] font-semibold after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[1.5px] after:bg-[#B69A65]'
                      : 'text-[#252525]/85'
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          {/* Right: Utility Icons */}
          <div className="flex items-center justify-end gap-0 sm:gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="w-11 h-11 flex items-center justify-center text-[#263B32] hover:bg-[#E8DDCC]/50 rounded-lg transition-colors shrink-0"
              aria-label="Search gemstones and jewellery"
            >
              <Search className="w-[18px] h-[18px] stroke-[1.75]" />
            </button>

            <Link
              to="/wishlist"
              className="hidden min-[400px]:flex relative w-11 h-11 items-center justify-center text-[#263B32] hover:bg-[#E8DDCC]/50 rounded-lg transition-colors shrink-0"
              aria-label="Wishlist"
            >
              <Heart className="w-[18px] h-[18px] stroke-[1.75]" />
              {user && wishlist.length > 0 && (
                <span className="absolute top-2 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#B69A65] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                  {wishlist.length}
                </span>
              )}
            </Link>

            {clerkEnabled ? (
              <div className="hidden sm:inline-flex items-center gap-1.5 shrink-0">
                <Show when="signed-out">
                  <Link
                    to={signInHref}
                    className="inline-flex items-center min-h-[38px] px-2.5 xl:px-3 rounded-lg border border-[#E8DDCC] bg-white hover:border-[#B69A65] text-[#263B32] text-xs font-semibold whitespace-nowrap transition-colors"
                  >
                    Sign In
                  </Link>
                  <Link
                    to={signUpHref}
                    className="inline-flex items-center min-h-[38px] px-2.5 xl:px-3.5 rounded-lg bg-[#263B32] hover:bg-[#10251D] text-white text-xs font-semibold whitespace-nowrap transition-colors"
                  >
                    Sign Up
                  </Link>
                </Show>
                <Show when="signed-in">
                  <div className="inline-flex items-center gap-2 min-h-[44px] px-1 shrink-0">
                    <div className="w-8 h-8 shrink-0 flex items-center justify-center">
                      <UserButton appearance={ASH_CLERK_APPEARANCE}>
                        <UserButton.MenuItems>
                          <UserButton.Action
                            label="My Account"
                            labelIcon={<User className="w-4 h-4" />}
                            onClick={() => navigate('/account')}
                          />
                          <UserButton.Action
                            label="Order History"
                            labelIcon={<Package className="w-4 h-4" />}
                            onClick={() => navigate('/account/orders')}
                          />
                        </UserButton.MenuItems>
                      </UserButton>
                    </div>
                    {user?.fullName && (
                      <Link
                        to="/account"
                        className="hidden 2xl:inline text-xs font-semibold text-[#263B32] hover:text-[#725B2C] whitespace-nowrap max-w-[110px] truncate"
                      >
                        {user.fullName.split(' ')[0]}
                      </Link>
                    )}
                  </div>
                </Show>
              </div>
            ) : (
              <div className="hidden sm:inline-flex items-center gap-1.5 shrink-0">
                {user ? (
                  <Link
                    to="/account"
                    className="inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] px-2 xl:px-2.5 text-[#263B32] hover:bg-[#E8DDCC]/50 rounded-lg transition-colors text-xs font-semibold whitespace-nowrap shrink-0"
                    aria-label="My account"
                  >
                    <User className="w-[18px] h-[18px] stroke-[1.75] shrink-0" />
                    <span className="hidden xl:inline">
                      {user.fullName ? user.fullName.split(' ')[0] : 'Account'}
                    </span>
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/login"
                      className="inline-flex items-center min-h-[38px] px-2.5 xl:px-3 rounded-lg border border-[#E8DDCC] bg-white hover:border-[#B69A65] text-[#263B32] text-xs font-semibold whitespace-nowrap transition-colors"
                    >
                      Sign In
                    </Link>
                    <Link
                      to="/login?mode=register"
                      className="inline-flex items-center min-h-[38px] px-2.5 xl:px-3.5 rounded-lg bg-[#263B32] hover:bg-[#10251D] text-white text-xs font-semibold whitespace-nowrap transition-colors"
                    >
                      Sign Up
                    </Link>
                  </>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="relative flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] px-1.5 sm:px-2.5 text-[#263B32] hover:bg-[#E8DDCC]/50 rounded-lg transition-colors shrink-0"
              aria-label={`Open shopping bag (${cartCount} items)`}
            >
              <ShoppingBag className="w-[18px] h-[18px] stroke-[1.75] shrink-0" />
              {cartCount > 0 && (
                <span className="sm:hidden absolute top-2 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#263B32] text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              )}
              <span className="hidden sm:inline text-xs font-semibold tabular-nums whitespace-nowrap">
                Bag ({cartCount})
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile & Tablet Navigation Drawer */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {mobileMenuOpen && (
              <div
                className="fixed inset-0 z-50 lg:hidden flex"
                role="dialog"
                aria-modal="true"
                aria-label="Mobile Navigation"
              >
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, pointerEvents: 'none' }}
                  transition={{ duration: 0.18 }}
                  onClick={closeMobileMenu}
                  className="fixed inset-0 bg-[#10251D]/45 backdrop-blur-[2px]"
                />
                <motion.aside
                  initial={{ x: '-100%' }}
                  animate={{ x: 0 }}
                  exit={{ x: '-100%', pointerEvents: 'none' }}
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  className="relative z-10 w-[min(88vw,20rem)] bg-[#F8F5EF] h-[100dvh] flex flex-col border-r border-[#E8DDCC]"
                >
                  <div className="px-4 h-14 sm:h-16 border-b border-[#E8DDCC] flex items-center justify-between shrink-0">
                    <span className="font-brand text-lg font-bold tracking-[0.02em] text-[#263B32]">
                      Ash &amp; Treasures
                    </span>
                    <button
                      type="button"
                      onClick={closeMobileMenu}
                      className="w-11 h-11 flex items-center justify-center text-[#263B32] hover:bg-[#E8DDCC]/50 rounded-lg"
                      aria-label="Close menu"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="flex-1 overflow-y-auto px-4 py-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4">
                    <button
                      type="button"
                      onClick={() => {
                        closeMobileMenu();
                        setSearchOpen(true);
                      }}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-white border border-[#E8DDCC] flex items-center gap-2.5 text-xs font-medium text-[#57534E] hover:border-[#B69A65] text-left"
                    >
                      <Search className="w-4 h-4 text-[#263B32] shrink-0" />
                      <span className="truncate">Search gemstones, jewellery, stone art...</span>
                    </button>

                    <nav className="space-y-1">
                      {NAV_LINKS.map((link) => (
                        <NavLink
                          key={link.to}
                          to={link.to}
                          end={link.to === '/'}
                          onClick={closeMobileMenu}
                          className={({ isActive }) =>
                            `flex items-center min-h-[44px] px-3.5 rounded-lg text-sm font-medium transition-colors ${
                              isActive
                                ? 'bg-[#263B32] text-white'
                                : 'text-[#252525] hover:bg-[#E8DDCC]/50'
                            }`
                          }
                        >
                          {link.label}
                        </NavLink>
                      ))}
                    </nav>

                    <div className="pt-4 border-t border-[#E8DDCC] space-y-2">
                      {clerkEnabled ? (
                        <>
                          <Show when="signed-out">
                            <div className="grid grid-cols-2 gap-2 px-1 pb-1">
                              <Link
                                to={signInHref}
                                onClick={closeMobileMenu}
                                className="flex items-center justify-center min-h-[44px] rounded-lg border border-[#B69A65] bg-white text-[#263B32] text-xs font-semibold hover:bg-[#E8DDCC]/40 transition-colors"
                              >
                                Sign In
                              </Link>
                              <Link
                                to={signUpHref}
                                onClick={closeMobileMenu}
                                className="flex items-center justify-center min-h-[44px] rounded-lg bg-[#263B32] text-white text-xs font-semibold hover:bg-[#10251D] transition-colors"
                              >
                                Sign Up
                              </Link>
                            </div>
                          </Show>
                          <Show when="signed-in">
                            <div className="flex items-center justify-between px-3.5 py-2 rounded-lg bg-white border border-[#E8DDCC] gap-2">
                              <Link
                                to="/account"
                                onClick={closeMobileMenu}
                                className="flex items-center gap-2 text-sm font-semibold text-[#263B32] min-w-0 flex-1"
                              >
                                <User className="w-4 h-4 text-[#B69A65] shrink-0" />
                                <span className="truncate">
                                  {user?.fullName
                                    ? `My Account (${user.fullName.split(' ')[0]})`
                                    : 'My Account'}
                                </span>
                              </Link>
                              <div className="w-8 h-8 shrink-0 flex items-center justify-center">
                                <UserButton appearance={ASH_CLERK_APPEARANCE} />
                              </div>
                            </div>
                          </Show>
                        </>
                      ) : user ? (
                        <Link
                          to="/account"
                          onClick={closeMobileMenu}
                          className="flex items-center gap-2 min-h-[44px] px-3.5 text-sm font-semibold text-[#263B32] hover:bg-[#E8DDCC]/50 rounded-lg"
                        >
                          <User className="w-4 h-4 text-[#B69A65] shrink-0" />
                          <span>
                            {user.fullName
                              ? `My Account (${user.fullName.split(' ')[0]})`
                              : 'My Account'}
                          </span>
                        </Link>
                      ) : (
                        <div className="grid grid-cols-2 gap-2 px-1 pb-1">
                          <Link
                            to="/login"
                            onClick={closeMobileMenu}
                            className="flex items-center justify-center min-h-[44px] rounded-lg border border-[#B69A65] bg-white text-[#263B32] text-xs font-semibold"
                          >
                            Sign In
                          </Link>
                          <Link
                            to="/login?mode=register"
                            onClick={closeMobileMenu}
                            className="flex items-center justify-center min-h-[44px] rounded-lg bg-[#263B32] text-white text-xs font-semibold"
                          >
                            Sign Up
                          </Link>
                        </div>
                      )}
                      <Link
                        to="/wishlist"
                        onClick={closeMobileMenu}
                        className="flex items-center gap-2 min-h-[44px] px-3.5 text-sm text-[#252525] hover:bg-[#E8DDCC]/50 rounded-lg"
                      >
                        <Heart className="w-4 h-4 text-[#B69A65] shrink-0" />
                        <span>Saved Wishlist{user ? ` (${wishlist.length})` : ''}</span>
                      </Link>
                      <Link
                        to="/return-policy"
                        onClick={closeMobileMenu}
                        className="flex items-center min-h-[44px] px-3.5 text-sm text-[#252525] hover:bg-[#E8DDCC]/50 rounded-lg"
                      >
                        14-Day Return &amp; Exchange
                      </Link>
                      <Link
                        to="/shipping-policy"
                        onClick={closeMobileMenu}
                        className="flex items-center min-h-[44px] px-3.5 text-sm text-[#252525] hover:bg-[#E8DDCC]/50 rounded-lg"
                      >
                        Shipping Policy
                      </Link>
                    </div>
                  </div>
                </motion.aside>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
