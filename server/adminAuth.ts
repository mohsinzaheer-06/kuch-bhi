import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import {
  getDb,
  hashToken,
  isEphemeralStorage,
  recordActivityLog,
  saveDb,
  type StoredAdminSession,
} from './store.ts';
import { isClerkServerConfigured, verifyClerkAdminIdentity } from './clerkAuth.ts';
import type { AdminAuthStatus, AdminRole, AdminUserSummary } from '../src/types.ts';

export const ADMIN_COOKIE_NAME = 'at_admin_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours
const MAX_FAILED_ATTEMPTS = 5;
const RATE_LIMIT_WINDOW_MS = 1000 * 60 * 15; // 15 minutes
const LOCKOUT_MS = 1000 * 60 * 15; // 15 minutes
const MAX_REVOKED_SESSIONS = 500;

// Runtime fallback signing secret if SESSION_SECRET / AUTH_SECRET is not supplied (never hardcoded or written to disk)
const EPHEMERAL_AUTH_SECRET = crypto.randomBytes(32).toString('hex');

export function getAuthSecret(): string {
  const configured =
    process.env.SESSION_SECRET?.trim() || process.env.AUTH_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_AUTH_SECRET;
}

export function isProductionRuntime(): boolean {
  return Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
}

export const AUTHORIZED_ADMIN_EMAIL = 'joengaylor@gmail.com';

export function getConfiguredAdminEmail(): string {
  return AUTHORIZED_ADMIN_EMAIL;
}

export function timingSafeEmailEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a.padEnd(128, ' '));
  const bufB = Buffer.from(b.padEnd(128, ' '));
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Resolves the authoritative admin role for a server-verified email address.
 * Strictly authorizes ONLY joengaylor@gmail.com; rejects every other email.
 * Never call with unverified client-supplied email strings.
 */
export function resolveAuthorizedClerkRole(verifiedEmail: string): AdminRole | null {
  const normalized = verifiedEmail.trim().toLowerCase();
  if (!normalized) return null;

  if (timingSafeEmailEqual(normalized, AUTHORIZED_ADMIN_EMAIL)) {
    return 'super_admin';
  }
  return null;
}

export function checkProductionEnvConfig(): {
  ok: boolean;
  missing: string[];
  message?: string;
} {
  if (!isClerkServerConfigured()) {
    return {
      ok: false,
      missing: ['CLERK_SECRET_KEY'],
      message:
        'Add CLERK_SECRET_KEY to your server environment variables to verify administrator sign-in securely with Clerk.',
    };
  }

  return { ok: true, missing: [] };
}

export function resolveAdminAuthMode(): 'clerk' | 'unconfigured' {
  return 'clerk';
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function extractSessionToken(req: Request): string | null {
  const cookies = parseCookies(req.headers.cookie);
  const rawCookie = cookies[ADMIN_COOKIE_NAME];
  if (rawCookie && rawCookie.length >= 24) {
    return rawCookie;
  }
  return null;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

function summarizeUserAgent(req: Request): string {
  const ua = String(req.headers['user-agent'] || '').trim();
  if (!ua) return 'Browser';
  return ua.slice(0, 80);
}

// Signed stateless session payload (HMAC-SHA256) so sessions survive serverless cold starts
interface SignedSessionPayload {
  sid: string;
  email: string;
  role: AdminRole;
  iat: number;
  exp: number;
}

function signSessionPayload(payload: SignedSessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySignedSessionToken(token: string): SignedSessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getAuthSecret())
    .update(encoded)
    .digest('base64url');

  const bufA = Buffer.from(providedSig);
  const bufB = Buffer.from(expectedSig);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf-8')
    ) as SignedSessionPayload;
    if (
      !parsed ||
      typeof parsed.sid !== 'string' ||
      typeof parsed.email !== 'string' ||
      !['super_admin', 'admin', 'staff'].includes(parsed.role) ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// In-memory sliding window rate limiter for admin verification attempts
interface RateBucket {
  attempts: number[];
  lockedUntil: number;
}
const loginRateBuckets = new Map<string, RateBucket>();

function getRateKey(req: Request, email: string): string {
  return `${getClientIp(req)}|${(email || 'unknown').toLowerCase()}`;
}

export function checkLoginRateLimit(
  req: Request,
  email: string
): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const keys = [getRateKey(req, email), `ip|${getClientIp(req)}`];

  for (const key of keys) {
    const bucket = loginRateBuckets.get(key);
    if (!bucket) continue;
    if (bucket.lockedUntil > now) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((bucket.lockedUntil - now) / 1000)),
      };
    }
    bucket.attempts = bucket.attempts.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
    if (bucket.attempts.length === 0) {
      loginRateBuckets.delete(key);
    }
  }
  return { allowed: true };
}

export function recordFailedLoginAttempt(req: Request, email: string): number {
  const now = Date.now();
  const keys: Array<{ key: string; limit: number }> = [
    { key: getRateKey(req, email), limit: MAX_FAILED_ATTEMPTS },
    { key: `ip|${getClientIp(req)}`, limit: MAX_FAILED_ATTEMPTS * 2 },
  ];
  let maxRetry = 0;

  for (const { key, limit } of keys) {
    const bucket = loginRateBuckets.get(key) || { attempts: [], lockedUntil: 0 };
    bucket.attempts = bucket.attempts.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
    bucket.attempts.push(now);
    if (bucket.attempts.length >= limit) {
      bucket.lockedUntil = now + LOCKOUT_MS;
      maxRetry = Math.max(maxRetry, Math.ceil(LOCKOUT_MS / 1000));
    }
    loginRateBuckets.set(key, bucket);
  }
  return maxRetry;
}

export function clearLoginRateLimit(req: Request, email: string): void {
  loginRateBuckets.delete(getRateKey(req, email));
}

function isHttpsRequest(req: Request): boolean {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  if (forwardedProto.includes('https')) return true;
  if (req.secure) return true;
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') return true;
  return false;
}

function buildCookieHeader(
  req: Request,
  token: string,
  maxAgeSeconds: number,
  isClear = false
): string {
  const value = isClear ? '' : encodeURIComponent(token);
  if (isHttpsRequest(req)) {
    return `${ADMIN_COOKIE_NAME}=${value}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSeconds}`;
  }
  return `${ADMIN_COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

export function createAdminSession(
  req: Request,
  res: Response,
  email: string,
  role: AdminRole = 'super_admin'
): StoredAdminSession {
  const db = getDb();
  const now = Date.now();
  const sid = `sess-${crypto.randomUUID().slice(0, 12)}`;
  const expMs = now + SESSION_TTL_MS;
  const expiresAtIso = new Date(expMs).toISOString();

  const signedToken = signSessionPayload({
    sid,
    email: email.toLowerCase(),
    role,
    iat: now,
    exp: expMs,
  });

  const tokenHash = hashToken(signedToken);

  db.adminSessions = (db.adminSessions || [])
    .filter((s) => Date.parse(s.expiresAt) > now)
    .slice(0, 24);

  const session: StoredAdminSession = {
    id: sid,
    tokenHash,
    email: email.toLowerCase(),
    role,
    createdAt: new Date(now).toISOString(),
    expiresAt: expiresAtIso,
    lastSeenAt: new Date(now).toISOString(),
    userAgentSummary: summarizeUserAgent(req),
  };

  db.adminSessions.unshift(session);
  saveDb(db);

  res.setHeader(
    'Set-Cookie',
    buildCookieHeader(req, signedToken, Math.floor(SESSION_TTL_MS / 1000))
  );
  return session;
}

export function destroyAdminSession(req: Request, res: Response): StoredAdminSession | null {
  const rawToken = extractSessionToken(req);
  let removed: StoredAdminSession | null = null;
  if (rawToken) {
    const db = getDb();
    const verified = verifySignedSessionToken(rawToken);
    if (!Array.isArray(db.revokedSessionIds)) db.revokedSessionIds = [];

    if (verified) {
      if (!db.revokedSessionIds.includes(verified.sid)) {
        db.revokedSessionIds.unshift(verified.sid);
        if (db.revokedSessionIds.length > MAX_REVOKED_SESSIONS) {
          db.revokedSessionIds = db.revokedSessionIds.slice(0, MAX_REVOKED_SESSIONS);
        }
      }
      const existing = (db.adminSessions || []).find((s) => s.id === verified.sid);
      removed = existing || {
        id: verified.sid,
        tokenHash: hashToken(rawToken),
        email: verified.email,
        role: verified.role,
        createdAt: new Date(verified.iat).toISOString(),
        expiresAt: new Date(verified.exp).toISOString(),
        lastSeenAt: new Date().toISOString(),
        userAgentSummary: summarizeUserAgent(req),
      };
      db.adminSessions = (db.adminSessions || []).filter((s) => s.id !== verified.sid);
      saveDb(db);
    } else {
      const tokenHash = hashToken(rawToken);
      const found = (db.adminSessions || []).find((s) => {
        if (s.tokenHash.length !== tokenHash.length) return false;
        return crypto.timingSafeEqual(Buffer.from(s.tokenHash), Buffer.from(tokenHash));
      });
      if (found) {
        removed = found;
        db.adminSessions = db.adminSessions.filter((s) => s.id !== found.id);
        saveDb(db);
      }
    }
  }
  res.setHeader('Set-Cookie', buildCookieHeader(req, '', 0, true));
  return removed;
}

export interface ValidatedAdminSession {
  id: string;
  email: string;
  role: AdminRole;
  expiresAt: string;
}

export function validateAdminSession(req: Request): ValidatedAdminSession | null {
  const rawToken = extractSessionToken(req);
  if (!rawToken) return null;

  const verified = verifySignedSessionToken(rawToken);
  if (!verified) return null;

  const db = getDb();
  if (Array.isArray(db.revokedSessionIds) && db.revokedSessionIds.includes(verified.sid)) {
    return null;
  }

  const normalizedEmail = verified.email.toLowerCase();
  const authoritativeRole = resolveAuthorizedClerkRole(normalizedEmail);
  if (!authoritativeRole) {
    return null;
  }

  return {
    id: verified.sid,
    email: normalizedEmail,
    role: authoritativeRole,
    expiresAt: new Date(verified.exp).toISOString(),
  };
}

/**
 * Validates admin access using either the signed HTTP-only session cookie OR
 * a server-verified Clerk JWT whose verified primary email matches ADMIN_EMAIL
 * or an authorized team administrator email.
 */
export async function validateAdminSessionAsync(
  req: Request
): Promise<ValidatedAdminSession | null> {
  const cookieSession = validateAdminSession(req);
  if (cookieSession) return cookieSession;

  if (!isClerkServerConfigured()) {
    return null;
  }

  const identity = await verifyClerkAdminIdentity(req);
  if (!identity) return null;

  const role = resolveAuthorizedClerkRole(identity.email);
  if (!role) return null;

  return {
    id: `clerk-${identity.clerkUserId}`,
    email: identity.email.toLowerCase(),
    role,
    expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
  };
}

export function verifyCsrfProtection(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const origin = req.headers.origin;
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();

  if (origin) {
    try {
      const originHost = new URL(origin).host;
      if (hostHeader && originHost !== hostHeader) {
        return false;
      }
    } catch {
      return false;
    }
  }

  const xrw = req.headers['x-requested-with'];
  if (typeof xrw === 'string' && xrw.trim().length > 0) {
    return true;
  }

  if (origin && hostHeader) {
    try {
      return new URL(origin).host === hostHeader;
    } catch {
      return false;
    }
  }

  return false;
}

export interface AdminAuthedRequest extends Request {
  adminEmail?: string;
  adminRole?: AdminRole;
  adminSessionId?: string;
}

export function requireAdminCsrf(req: Request, res: Response, next: NextFunction): void {
  if (!verifyCsrfProtection(req)) {
    res.status(403).json({
      error: 'Cross-site request verification failed. Please refresh and try again.',
    });
    return;
  }
  next();
}

export async function requireAdmin(
  req: AdminAuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const session = await validateAdminSessionAsync(req);
    if (!session) {
      res.status(401).json({
        error: 'Unauthorized. Please sign in to the Ash & Treasures Admin Panel.',
      });
      return;
    }
    if (!verifyCsrfProtection(req)) {
      res.status(403).json({
        error: 'Forbidden. Invalid request origin or missing CSRF verification header.',
      });
      return;
    }
    req.adminEmail = session.email;
    req.adminRole = session.role;
    req.adminSessionId = session.id;
    next();
  } catch {
    res.status(401).json({
      error: 'Unauthorized. Could not verify administrator session.',
    });
  }
}

export function requireRole(...allowedRoles: AdminRole[]) {
  return (req: AdminAuthedRequest, res: Response, next: NextFunction): void => {
    const role = req.adminRole;
    if (!role || !allowedRoles.includes(role)) {
      res.status(403).json({
        error: 'Forbidden. Your administrator role does not have permission for this action.',
      });
      return;
    }
    next();
  };
}

export function getAdminAuthStatus(req: Request): AdminAuthStatus {
  const mode = resolveAdminAuthMode();
  const session = validateAdminSession(req);
  const envCheck = checkProductionEnvConfig();
  return {
    authenticated: Boolean(session),
    needsSetup: false,
    authMode: mode,
    adminEmail: session?.email,
    role: session?.role,
    sessionExpiresAt: session?.expiresAt,
    configError: !envCheck.ok ? envCheck.message : undefined,
  };
}

export async function getAdminAuthStatusAsync(req: Request): Promise<AdminAuthStatus> {
  const mode = resolveAdminAuthMode();
  const session = await validateAdminSessionAsync(req);
  const envCheck = checkProductionEnvConfig();
  return {
    authenticated: Boolean(session),
    needsSetup: false,
    authMode: mode,
    adminEmail: session?.email,
    role: session?.role,
    sessionExpiresAt: session?.expiresAt,
    configError: !envCheck.ok ? envCheck.message : undefined,
  };
}

export function listAdminUsers(): AdminUserSummary[] {
  return [
    {
      id: 'env-super-admin',
      email: AUTHORIZED_ADMIN_EMAIL,
      name: 'Primary Owner',
      role: 'super_admin',
      source: 'env',
      createdAt: '',
      updatedAt: '',
    },
  ];
}

export function createAdminUser(_params: {
  email: string;
  name: string;
  role: AdminRole;
  actor: string;
}): { ok: true; user: AdminUserSummary } | { ok: false; status: number; error: string } {
  return {
    ok: false,
    status: 403,
    error: 'Only the primary owner email is authorized to access the admin panel.',
  };
}

export function deleteAdminUser(
  _id: string,
  _actor: string
): { ok: true } | { ok: false; status: number; error: string } {
  return {
    ok: false,
    status: 403,
    error: 'The primary owner account cannot be deleted from the dashboard.',
  };
}

export function getAdminSecuritySummary() {
  const mode = resolveAdminAuthMode();
  const db = getDb();
  const now = Date.now();
  const activeSessionsCount = (db.adminSessions || []).filter(
    (s) => Date.parse(s.expiresAt) > now
  ).length;
  return {
    authMode: mode,
    envEmailConfigured: Boolean(getConfiguredAdminEmail()),
    clerkServerConfigured: isClerkServerConfigured(),
    isEphemeralStorage: isEphemeralStorage(),
    sessionTtlHours: Math.round(SESSION_TTL_MS / (1000 * 60 * 60)),
    activeSessionsCount,
    rateLimitMaxAttempts: MAX_FAILED_ATTEMPTS,
    rateLimitWindowMinutes: Math.round(RATE_LIMIT_WINDOW_MS / (1000 * 60)),
  };
}
