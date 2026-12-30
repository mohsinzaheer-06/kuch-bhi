import type { ComponentProps } from 'react';
import type { ClerkProvider } from '@clerk/react';

export const CLERK_PUBLISHABLE_KEY: string =
  typeof __CLERK_PUBLISHABLE_KEY__ === 'string' ? __CLERK_PUBLISHABLE_KEY__.trim() : '';

export const IS_CLERK_CONFIGURED: boolean =
  Boolean(CLERK_PUBLISHABLE_KEY) && /^pk_(test|live)_/.test(CLERK_PUBLISHABLE_KEY);

export const CHECKOUT_REDIRECT_STORAGE_KEY = 'ash_treasures_checkout_redirect_v1';

export function sanitizeRedirectPath(raw: string | null | undefined, fallback = '/account'): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return fallback;
  return trimmed;
}

export function isApplePrivateRelayEmail(email: string | undefined | null): boolean {
  if (!email) return false;
  return email.toLowerCase().endsWith('@privaterelay.appleid.com');
}

type ClerkAppearance = ComponentProps<typeof ClerkProvider>['appearance'];

/**
 * Global Ash & Treasures theme for ClerkProvider, <UserButton />, and modals.
 * Keeps colorNeutral dark so Clerk Core 3 secondary/social buttons and footers
 * stay crisp and high-contrast instead of washing out to pale cream.
 */
export const ASH_CLERK_APPEARANCE: ClerkAppearance = {
  variables: {
    colorPrimary: '#263B32',
    colorPrimaryForeground: '#FFFFFF',
    colorBackground: '#FFFFFF',
    colorInput: '#FCF9F3',
    colorInputForeground: '#252525',
    colorForeground: '#252525',
    colorMuted: '#F8F5EF',
    colorMutedForeground: '#57534E',
    colorBorder: '#E8DDCC',
    colorRing: '#B69A65',
    colorDanger: '#93000a',
    colorSuccess: '#263B32',
    colorNeutral: '#252525',
    fontFamily: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
    fontFamilyButtons: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
    borderRadius: '0.625rem',
  },
  elements: {
    modalContent: 'max-w-[calc(100vw-2rem)]',
    headerTitle: 'font-serif text-2xl font-medium text-[#263B32] tracking-tight',
    headerSubtitle: 'text-xs sm:text-sm text-[#57534E]',
    socialButtonsBlockButton:
      'min-h-[44px] w-full rounded-lg border border-[#E8DDCC] bg-[#FFFFFF] hover:bg-[#FCF9F3] hover:border-[#B69A65] text-[#263B32] text-sm font-medium transition-colors shadow-none',
    socialButtonsBlockButtonText: '!text-[#263B32] !opacity-100 font-semibold',
    socialButtonsIconButton:
      'min-h-[44px] rounded-lg border border-[#E8DDCC] bg-[#FFFFFF] hover:bg-[#FCF9F3] hover:border-[#B69A65] shadow-none',
    dividerLine: 'bg-[#E8DDCC]',
    dividerText: 'text-[11px] font-semibold uppercase tracking-[0.08em] text-[#725B2C]',
    formFieldLabel: 'text-xs font-semibold text-[#263B32]',
    formFieldInput:
      'min-h-[44px] rounded-lg border border-[#E8DDCC] bg-[#FCF9F3] text-base sm:text-sm text-[#252525] focus:border-[#B69A65] focus:ring-0',
    formButtonPrimary:
      'min-h-[46px] rounded-lg bg-[#263B32] hover:bg-[#10251D] text-white text-sm font-semibold shadow-none transition-colors',
    footer: 'bg-[#FCF9F3] border-t border-[#E8DDCC] rounded-b-2xl',
    footerAction: 'bg-transparent',
    footerActionText: 'text-xs text-[#57534E]',
    footerActionLink: 'text-[#263B32] font-semibold hover:text-[#725B2C] underline underline-offset-4',
    footerPages: 'bg-transparent',
    identityPreviewText: 'text-sm text-[#263B32]',
    identityPreviewEditButton: 'text-[#725B2C] hover:text-[#263B32]',
    formResendCodeLink: 'text-[#263B32] font-semibold hover:text-[#725B2C]',
    alert:
      'w-full max-w-full box-border rounded-xl border border-[#ffdad6] bg-[#ffdad6]/60 text-[#93000a] text-xs break-words',
    alertText: 'break-words min-w-0',
    userButtonBox: 'shrink-0',
    userButtonTrigger:
      'rounded-full focus:outline-none focus:ring-2 focus:ring-[#B69A65] focus:ring-offset-1',
    userButtonAvatarBox: 'w-8 h-8 ring-1 ring-[#E8DDCC]',
    userButtonPopoverCard: 'border border-[#E8DDCC] rounded-2xl bg-white shadow-lg',
    userButtonPopoverActionButton: 'text-[#252525] hover:bg-[#FCF9F3] hover:text-[#263B32]',
    userButtonPopoverActionButtonText: 'text-xs font-medium',
    userButtonPopoverFooter: 'border-t border-[#E8DDCC]',
  },
};

/**
 * Scoped appearance specifically for embedded <SignIn /> and <SignUp /> cards.
 * Places the rounded border & background on cardBox so Clerk's footer sits
 * cleanly inside the single unified card frame with zero background overhang.
 */
export const ASH_CLERK_AUTH_APPEARANCE: ClerkAppearance = {
  ...ASH_CLERK_APPEARANCE,
  elements: {
    ...ASH_CLERK_APPEARANCE?.elements,
    rootBox: 'w-full max-w-[26rem]',
    cardBox:
      'w-full max-w-full bg-white border border-[#E8DDCC] rounded-2xl shadow-[0_14px_34px_-12px_rgba(38,59,50,0.12)] overflow-hidden',
    card: 'w-full max-w-full box-border bg-white border-0 rounded-none shadow-none px-5 py-6 sm:px-7 sm:py-7',
    footer: 'bg-[#FCF9F3] border-t border-[#E8DDCC] rounded-none shadow-none',
  },
};
