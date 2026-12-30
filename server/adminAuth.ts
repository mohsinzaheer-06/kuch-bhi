import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import {
  getDb,
  hashPassword,
  hashToken,
  isEphemeralStorage,
  isValidPasswordHash,
  recordActivityLog,
  saveDb,
  verifyPassword,
  type StoredAdminSession,
} from './store.ts';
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

export function isSessionSecretConfigured(): boolean {
  const configured =
    process.env.SESSION_SECRET?.trim() || process.env.AUTH_SECRET?.trim();
  return Boolean(configured && configured.length >= 16);
}

export function isProductionRuntime(): boolean {
  return Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
}

export function getConfiguredAdminCredentials(): {
  email: string;
  passwordHash: string;
} | null {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const passwordHash = process.env.ADMIN_PASSWORD_HASH?.trim();
  if (email && passwordHash) {
    return { email, passwordHash };
  }
  return null;
}

export function checkProductionEnvConfig(): {
  ok: boolean;
  missing: string[];
  invalidHash: boolean;
  message?: string;
} {
  const email = process.env.ADMIN_EMAIL?.trim();
  const passwordHash = process.env.ADMIN_PASSWORD_HASH?.trim();
  const hasSecret = isSessionSecretConfigured();
  const missing: string[] = [];

  if (!email) missing.push('ADMIN_EMAIL');
  if (!passwordHash) missing.push('ADMIN_PASSWORD_HASH');
  if (!hasSecret) missing.push('SESSION_SECRET');

  const invalidHash = Boolean(passwordHash && !isValidPasswordHash(passwordHash));

  if (invalidHash) {
    return {
      ok: false,
      missing,
      invalidHash: true,
      message:
        'Administrator password hash is invalid. Set ADMIN_PASSWORD_HASH to a valid bcrypt hash generated locally with "node scripts/hash-password.mjs".',
    };
  }

  if (missing.length > 0 && isProductionRuntime()) {
    return {
      ok: false,
      missing,
      invalidHash: false,
      message:
        'Administrator authentication is not fully configured on the server. Ensure ADMIN_EMAIL, ADMIN_PASSWORD_HASH, and SESSION_SECRET (min. 16 characters) are configured in environment variables.',
    };
  }

  return { ok: true, missing, invalidHash: false };
}

export function resolveAdminAuthMode(): 'env' | 'claimed' | 'unconfigured' {
  if (getConfiguredAdminCredentials()) return 'env';
  if (isProductionRuntime()) return 'unconfigured';
  const db = getDb();
  if (db.adminAccount && db.adminAccount.email && db.adminAccount.passwordHash) {
    return 'claimed';
  }
  return 'unconfigured';
}

export function getEffectiveAdminCredentials(): {
  email: string;
  passwordHash: string;
  mode: 'env' | 'claimed';
} | null {
  const envCreds = getConfiguredAdminCredentials();
  if (envCreds) {
    return { ...envCreds, mode: 'env' };
  }
  if (isProductionRuntime()) return null;
  const db = getDb();
  if (db.adminAccount && db.adminAccount.email && db.adminAccount.passwordHash) {
    return {
      email: db.adminAccount.email.trim().toLowerCase(),
      passwordHash: db.adminAccount.passwordHash.trim(),
      mode: 'claimed',
    };
  }
  return null;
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
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SignedSessionPayload;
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

// In-memory sliding window rate limiter for admin login & setup attempts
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

  // Best-effort session registry tracking for active count & revocation visibility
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

  // Ensure the account still exists and is authorized
  const envCreds = getConfiguredAdminCredentials();
  const claimed = db.adminAccount;
  const normalizedEmail = verified.email.toLowerCase();

  const matchesEnv = Boolean(envCreds && normalizedEmail === envCreds.email.toLowerCase());
  const matchesClaimed = Boolean(
    !envCreds && !isProductionRuntime() && claimed && normalizedEmail === claimed.email.toLowerCase()
  );
  const dbAdmin = (db.adminUsers || []).find((u) => u.email.toLowerCase() === normalizedEmail);

  if (!matchesEnv && !matchesClaimed && !dbAdmin) {
    return null;
  }

  const authoritativeRole: AdminRole = matchesEnv || matchesClaimed ? 'super_admin' : dbAdmin!.role;

  return {
    id: verified.sid,
    email: normalizedEmail,
    role: authoritativeRole,
    expiresAt: new Date(verified.exp).toISOString(),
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

export function requireAdmin(req: AdminAuthedRequest, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store');
  const session = validateAdminSession(req);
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
    needsSetup: mode === 'unconfigured' && !isProductionRuntime() && !envCheck.invalidHash,
    authMode: mode,
    adminEmail: session?.email,
    role: session?.role,
    sessionExpiresAt: session?.expiresAt,
    configError: !envCheck.ok ? envCheck.message : undefined,
  };
}

export function claimOneTimeAdminAccount(
  req: Request,
  email: string,
  password: string
): { ok: true; email: string } | { ok: false; status: number; error: string } {
  if (isProductionRuntime()) {
    return {
      ok: false,
      status: 403,
      error:
        'One-time web setup is disabled in production. Configure ADMIN_EMAIL, ADMIN_PASSWORD_HASH, and SESSION_SECRET in your hosting environment variables.',
    };
  }
  const mode = resolveAdminAuthMode();
  if (mode !== 'unconfigured') {
    return {
      ok: false,
      status: 403,
      error: 'Initial admin setup is already locked. Please sign in instead.',
    };
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return { ok: false, status: 400, error: 'Please enter a valid email address.' };
  }
  if (!password || password.length < 10) {
    return {
      ok: false,
      status: 400,
      error: 'Password must be at least 10 characters long.',
    };
  }

  const db = getDb();
  const nowIso = new Date().toISOString();
  db.adminAccount = {
    email: normalizedEmail,
    passwordHash: hashPassword(password),
    claimedAt: nowIso,
    updatedAt: nowIso,
  };
  recordActivityLog(db, {
    action: 'admin_setup_claimed',
    category: 'auth',
    targetType: 'admin_account',
    targetId: normalizedEmail,
    summary: `Initial administrator account claimed (${normalizedEmail})`,
    actor: normalizedEmail,
  });
  saveDb(db);
  void req;
  return { ok: true, email: normalizedEmail };
}

function timingSafeEmailEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a.padEnd(128, ' '));
  const bufB = Buffer.from(b.padEnd(128, ' '));
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export function verifyAdminLogin(
  email: string,
  password: string
):
  | { ok: true; email: string; role: AdminRole }
  | { ok: false; mode: 'unconfigured' | 'misconfigured' | 'invalid'; message?: string } {
  const envCheck = checkProductionEnvConfig();
  if (!envCheck.ok) {
    return { ok: false, mode: 'misconfigured', message: envCheck.message };
  }

  const submittedEmail = email.trim().toLowerCase();

  // 1) Check primary owner credentials (env or local claimed fallback)
  const primary = getEffectiveAdminCredentials();
  if (primary) {
    if (primary.mode === 'env' && !isValidPasswordHash(primary.passwordHash)) {
      return {
        ok: false,
        mode: 'misconfigured',
        message:
          'Administrator password hash is invalid. Set ADMIN_PASSWORD_HASH to a valid bcrypt hash generated locally with "node scripts/hash-password.mjs".',
      };
    }
    const emailMatch = timingSafeEmailEqual(submittedEmail, primary.email.toLowerCase());
    const passwordMatch = verifyPassword(password, primary.passwordHash);
    if (emailMatch && passwordMatch) {
      return { ok: true, email: primary.email.toLowerCase(), role: 'super_admin' };
    }
  }

  // 2) Check additional database-managed admin/staff accounts
  const db = getDb();
  const dbAdmin = (db.adminUsers || []).find((u) => u.email.toLowerCase() === submittedEmail);
  if (dbAdmin && verifyPassword(password, dbAdmin.passwordHash)) {
    return { ok: true, email: dbAdmin.email.toLowerCase(), role: dbAdmin.role };
  }

  if (!primary && (!db.adminUsers || db.adminUsers.length === 0)) {
    return { ok: false, mode: 'unconfigured' };
  }

  return { ok: false, mode: 'invalid' };
}

export function listAdminUsers(): AdminUserSummary[] {
  const list: AdminUserSummary[] = [];
  const envCreds = getConfiguredAdminCredentials();
  if (envCreds) {
    list.push({
      id: 'env-super-admin',
      email: envCreds.email,
      name: 'Primary Owner (Environment)',
      role: 'super_admin',
      source: 'env',
      createdAt: '',
      updatedAt: '',
    });
  }
  const db = getDb();
  if (!envCreds && !isProductionRuntime() && db.adminAccount) {
    list.push({
      id: 'claimed-super-admin',
      email: db.adminAccount.email,
      name: 'Primary Owner (Claimed)',
      role: 'super_admin',
      source: 'database',
      createdAt: db.adminAccount.claimedAt,
      updatedAt: db.adminAccount.updatedAt,
    });
  }
  for (const u of db.adminUsers || []) {
    list.push({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      source: 'database',
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    });
  }
  return list;
}

export function createAdminUser(params: {
  email: string;
  name: string;
  role: AdminRole;
  password: string;
  actor: string;
}): { ok: true; user: AdminUserSummary } | { ok: false; status: number; error: string } {
  const normalizedEmail = params.email.trim().toLowerCase();
  const cleanName = params.name.trim() || normalizedEmail.split('@')[0];

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return { ok: false, status: 400, error: 'Please enter a valid email address.' };
  }
  if (!['super_admin', 'admin', 'staff'].includes(params.role)) {
    return { ok: false, status: 400, error: 'Role must be super_admin, admin, or staff.' };
  }
  if (!params.password || params.password.length < 10) {
    return { ok: false, status: 400, error: 'Password must be at least 10 characters long.' };
  }

  const envCreds = getConfiguredAdminCredentials();
  const db = getDb();

  if (
    (envCreds && envCreds.email.toLowerCase() === normalizedEmail) ||
    (!envCreds && db.adminAccount?.email.toLowerCase() === normalizedEmail) ||
    (db.adminUsers || []).some((u) => u.email.toLowerCase() === normalizedEmail)
  ) {
    return { ok: false, status: 409, error: 'An administrator with this email already exists.' };
  }

  const nowIso = new Date().toISOString();
  const record = {
    id: `adm-${crypto.randomUUID().slice(0, 8)}`,
    email: normalizedEmail,
    name: cleanName,
    role: params.role,
    passwordHash: hashPassword(params.password),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  if (!Array.isArray(db.adminUsers)) db.adminUsers = [];
  db.adminUsers.push(record);
  recordActivityLog(db, {
    action: 'admin_user_created',
    category: 'settings',
    targetType: 'admin_user',
    targetId: record.id,
    summary: `Added ${record.role} account (${record.email})`,
    actor: params.actor,
  });
  saveDb(db);

  return {
    ok: true,
    user: {
      id: record.id,
      email: record.email,
      name: record.name,
      role: record.role,
      source: 'database',
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    },
  };
}

export function deleteAdminUser(
  id: string,
  actor: string
): { ok: true } | { ok: false; status: number; error: string } {
  if (id === 'env-super-admin' || id === 'claimed-super-admin') {
    return {
      ok: false,
      status: 403,
      error: 'The primary owner account cannot be deleted from the dashboard.',
    };
  }
  const db = getDb();
  const target = (db.adminUsers || []).find((u) => u.id === id);
  if (!target) {
    return { ok: false, status: 404, error: 'Administrator account not found.' };
  }
  if (target.email.toLowerCase() === actor.toLowerCase()) {
    return { ok: false, status: 400, error: 'You cannot delete your own currently signed-in account.' };
  }

  db.adminUsers = db.adminUsers.filter((u) => u.id !== id);
  recordActivityLog(db, {
    action: 'admin_user_deleted',
    category: 'settings',
    targetType: 'admin_user',
    targetId: target.id,
    summary: `Removed ${target.role} account (${target.email})`,
    actor,
  });
  saveDb(db);
  return { ok: true };
}

export function getAdminSecuritySummary() {
  const mode = resolveAdminAuthMode();
  const db = getDb();
  const now = Date.now();
  const activeSessionsCount = (db.adminSessions || []).filter(
    (s) => Date.parse(s.expiresAt) > now
  ).length;
  const rawHash = process.env.ADMIN_PASSWORD_HASH?.trim();
  return {
    authMode: mode,
    envEmailConfigured: Boolean(process.env.ADMIN_EMAIL?.trim()),
    envHashConfigured: Boolean(rawHash),
    envHashFormatValid: rawHash ? isValidPasswordHash(rawHash) : false,
    envSecretConfigured: isSessionSecretConfigured(),
    sessionSecretConfigured: isSessionSecretConfigured(),
    isEphemeralStorage: isEphemeralStorage(),
    hashAlgorithm: 'bcrypt',
    sessionTtlHours: Math.round(SESSION_TTL_MS / (1000 * 60 * 60)),
    activeSessionsCount,
    rateLimitMaxAttempts: MAX_FAILED_ATTEMPTS,
    rateLimitWindowMinutes: Math.round(RATE_LIMIT_WINDOW_MS / (1000 * 60)),
  };
}
