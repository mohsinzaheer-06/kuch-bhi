import { createClerkClient, verifyToken } from '@clerk/express';
import type { Request } from 'express';
import { getDb, saveDb, type StoredUser } from './store.ts';

export function getClerkSecretKey(): string {
  return (process.env.CLERK_SECRET_KEY || '').trim();
}

export function getClerkPublishableKey(): string {
  return (
    process.env.VITE_CLERK_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ||
    process.env.CLERK_PUBLISHABLE_KEY ||
    ''
  ).trim();
}

export function isClerkServerConfigured(): boolean {
  return Boolean(getClerkSecretKey());
}

/**
 * Verifies a Clerk Bearer session JWT strictly via @clerk/express verifyToken.
 * Returns the verified unique Clerk user ID (token `sub` claim), never email.
 */
export async function verifyClerkRequestToken(req: Request): Promise<string | null> {
  const secretKey = getClerkSecretKey();
  if (!secretKey) return null;

  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!bearerToken) return null;

  // Clerk JWTs always have 3 dot-separated base64url segments
  if (bearerToken.split('.').length !== 3) return null;

  try {
    const payload = await verifyToken(bearerToken, {
      secretKey,
    });
    const clerkUserId = typeof payload?.sub === 'string' ? payload.sub.trim() : '';
    return clerkUserId || null;
  } catch {
    return null;
  }
}

const verifiedClerkEmailCache = new Map<string, { email: string; expiresAt: number }>();
const CLERK_EMAIL_CACHE_TTL_MS = 60_000;

/**
 * Verifies a Clerk Bearer JWT and resolves the user's VERIFIED primary email from Clerk's API.
 * Never trusts any client-supplied email string. Returns null if token or email verification fails.
 */
export async function verifyClerkAdminIdentity(
  req: Request
): Promise<{ clerkUserId: string; email: string } | null> {
  const clerkUserId = await verifyClerkRequestToken(req);
  if (!clerkUserId) return null;

  const now = Date.now();
  const cached = verifiedClerkEmailCache.get(clerkUserId);
  if (cached && cached.expiresAt > now) {
    return { clerkUserId, email: cached.email };
  }

  const secretKey = getClerkSecretKey();
  if (!secretKey) return null;

  try {
    const client = createClerkClient({ secretKey });
    const remote = await client.users.getUser(clerkUserId);
    const primaryEmailObj =
      remote.emailAddresses.find((e) => e.id === remote.primaryEmailAddressId) ||
      remote.emailAddresses[0];

    const email = primaryEmailObj?.emailAddress?.trim().toLowerCase() || '';
    const isVerified = primaryEmailObj?.verification?.status === 'verified';
    if (!email || !isVerified) return null;

    verifiedClerkEmailCache.set(clerkUserId, {
      email,
      expiresAt: now + CLERK_EMAIL_CACHE_TTL_MS,
    });
    if (verifiedClerkEmailCache.size > 500) {
      for (const [k, v] of verifiedClerkEmailCache.entries()) {
        if (v.expiresAt <= now) verifiedClerkEmailCache.delete(k);
      }
    }
    return { clerkUserId, email };
  } catch {
    return null;
  }
}

/**
 * Looks up or provisions a store customer record keyed strictly by unique Clerk user ID.
 * Never links accounts by matching email address (protects against takeover and supports
 * Apple private relay emails and optional names).
 */
export async function ensureClerkStoreUser(clerkUserId: string): Promise<StoredUser> {
  const db = getDb();
  let user = db.users.find((u) => u.clerkUserId === clerkUserId || u.id === clerkUserId);

  let clerkProfile: {
    fullName?: string;
    email?: string;
    phone?: string;
    imageUrl?: string;
  } = {};

  const secretKey = getClerkSecretKey();
  if (secretKey) {
    try {
      const client = createClerkClient({ secretKey });
      const remote = await client.users.getUser(clerkUserId);
      const primaryEmailObj =
        remote.emailAddresses.find((e) => e.id === remote.primaryEmailAddressId) ||
        remote.emailAddresses[0];
      const primaryPhoneObj =
        remote.phoneNumbers.find((p) => p.id === remote.primaryPhoneNumberId) ||
        remote.phoneNumbers[0];
      const combinedName = [remote.firstName, remote.lastName]
        .filter((part): part is string => Boolean(part && part.trim()))
        .join(' ')
        .trim();

      clerkProfile = {
        fullName: combinedName || remote.username || undefined,
        email: primaryEmailObj?.emailAddress?.trim().toLowerCase() || undefined,
        phone: primaryPhoneObj?.phoneNumber?.trim() || undefined,
        imageUrl: remote.imageUrl || undefined,
      };
    } catch {
      // Proceed gracefully with minimal Clerk ID record if Clerk profile fetch fails temporarily
    }
  }

  if (user) {
    let changed = false;
    if (!user.clerkUserId) {
      user.clerkUserId = clerkUserId;
      changed = true;
    }
    if (user.authProvider !== 'clerk') {
      user.authProvider = 'clerk';
      changed = true;
    }
    if (clerkProfile.imageUrl && user.imageUrl !== clerkProfile.imageUrl) {
      user.imageUrl = clerkProfile.imageUrl;
      changed = true;
    }
    if (clerkProfile.email && !user.email) {
      user.email = clerkProfile.email;
      changed = true;
    }
    if (clerkProfile.fullName && !user.fullName) {
      user.fullName = clerkProfile.fullName;
      changed = true;
    }
    if (clerkProfile.phone && !user.phone) {
      user.phone = clerkProfile.phone;
      changed = true;
    }
    if (changed) saveDb(db);
    return user;
  }

  const nowIso = new Date().toISOString();
  const newUser: StoredUser = {
    id: clerkUserId,
    clerkUserId,
    authProvider: 'clerk',
    imageUrl: clerkProfile.imageUrl,
    fullName: clerkProfile.fullName || '',
    email: clerkProfile.email || '',
    phone: clerkProfile.phone || '',
    // Empty hash ensures a Clerk-authenticated account can never authenticate via password route
    passwordHash: '',
    consentAccepted: true,
    consentTimestamp: nowIso,
    marketingOptIn: false,
    savedAddresses: [],
    savedPaymentMethods: [],
    savedCart: [],
    savedWishlist: [],
    createdAt: nowIso,
  };

  db.users.unshift(newUser);
  saveDb(db);
  return newUser;
}
