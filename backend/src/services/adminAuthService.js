import crypto from 'node:crypto';

/**
 * Server-side administrator authentication and HMAC-SHA256 bearer token verification.
 * Credentials and signing keys remain strictly on the server via environment variables;
 * browser localStorage roles or unsigned tokens are rejected cleanly.
 */

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
const TOKEN_TTL_SECONDS = 8 * 60 * 60; // 8 hours

function getSigningSecret() {
  const configured = process.env.ADMIN_AUTH_SECRET?.trim();
  return configured || EPHEMERAL_FALLBACK_SECRET;
}

function safeDigestEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Reports whether server-side admin credentials are configured (never exposes secret values).
 */
export function getAdminAuthConfigStatus() {
  const email = process.env.ADMIN_EMAIL?.trim() || '';
  const password = process.env.ADMIN_PASSWORD || '';
  const pin = process.env.ADMIN_PIN?.trim() || '';
  const missingKeys = [];
  if (!email) missingKeys.push('ADMIN_EMAIL');
  if (!password) missingKeys.push('ADMIN_PASSWORD');

  return {
    configured: Boolean(email && password),
    emailConfigured: Boolean(email),
    passwordConfigured: Boolean(password),
    pinRequired: Boolean(pin),
    signingSecretConfigured: Boolean(process.env.ADMIN_AUTH_SECRET?.trim()),
    missingKeys
  };
}

/**
 * Signs an admin session token with HMAC-SHA256.
 */
export function issueAdminToken({ email, name = 'MVR Admin Desk' }) {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: email,
    name,
    role: 'admin',
    iat: nowSec,
    exp: nowSec + TOKEN_TTL_SECONDS
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');

  return {
    token: `${payloadB64}.${sigB64}`,
    expiresAt: new Date(payload.exp * 1000).toISOString(),
    payload
  };
}

/**
 * Verifies a server-issued admin token string.
 */
export function verifyAdminToken(token) {
  if (!token || typeof token !== 'string') {
    return { valid: false, code: 'MISSING_TOKEN', error: 'Authentication token is missing.' };
  }

  const parts = token.trim().split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, code: 'MALFORMED_TOKEN', error: 'Malformed administrator token.' };
  }

  const [payloadB64, sigB64] = parts;
  const expectedSigB64 = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payloadB64)
    .digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf8');
  const expectedBuf = Buffer.from(expectedSigB64, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return { valid: false, code: 'INVALID_SIGNATURE', error: 'Invalid or tampered administrator token.' };
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return { valid: false, code: 'CORRUPT_PAYLOAD', error: 'Corrupt administrator token payload.' };
  }

  if (!payload || payload.role !== 'admin' || typeof payload.sub !== 'string' || !payload.sub) {
    return { valid: false, code: 'FORBIDDEN_ROLE', error: 'Administrator privileges are required.' };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || nowSec >= payload.exp) {
    return { valid: false, code: 'TOKEN_EXPIRED', error: 'Administrator session expired. Please sign in again.' };
  }

  return {
    valid: true,
    admin: {
      email: payload.sub,
      name: payload.name || 'MVR Admin Desk',
      role: 'admin',
      iat: payload.iat,
      exp: payload.exp
    }
  };
}

/**
 * Validates admin login credentials strictly on the backend against server env config.
 */
export function authenticateAdminCredentials({ email = '', password = '', pin = '' } = {}) {
  const status = getAdminAuthConfigStatus();
  if (!status.configured) {
    return {
      success: false,
      statusCode: 503,
      code: 'ADMIN_AUTH_NOT_CONFIGURED',
      error: `Server administrator login is not configured yet (missing: ${status.missingKeys.join(', ')}). Configure backend environment variables first.`,
      missingKeys: status.missingKeys
    };
  }

  const normalizedInputEmail = String(email || '').trim().toLowerCase();
  const expectedEmail = process.env.ADMIN_EMAIL.trim().toLowerCase();
  const expectedPassword = process.env.ADMIN_PASSWORD;
  const expectedPin = process.env.ADMIN_PIN?.trim() || '';

  const emailOk = safeDigestEqual(normalizedInputEmail, expectedEmail);
  const passwordOk = safeDigestEqual(String(password || ''), expectedPassword);
  const pinOk = !expectedPin || safeDigestEqual(String(pin || '').trim(), expectedPin);

  if (!emailOk || !passwordOk || !pinOk) {
    return {
      success: false,
      statusCode: 401,
      code: 'INVALID_ADMIN_CREDENTIALS',
      error: 'Invalid administrator credentials. Verify admin email, password, and 2FA security PIN.'
    };
  }

  const adminName = process.env.ADMIN_NAME?.trim() || 'MVR Admin Desk';
  const issued = issueAdminToken({ email: expectedEmail, name: adminName });

  return {
    success: true,
    statusCode: 200,
    token: issued.token,
    expiresAt: issued.expiresAt,
    admin: {
      email: expectedEmail,
      name: adminName,
      role: 'admin'
    }
  };
}

/**
 * Extracts bearer/header token from Express request.
 */
export function extractAdminTokenFromRequest(req) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization;
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  const headerToken = req.headers?.['x-admin-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  return null;
}

/**
 * Express middleware enforcing verified server admin authorization on admin endpoints.
 */
export function requireAdminAuth(req, res, next) {
  const status = getAdminAuthConfigStatus();
  if (!status.configured) {
    return res.status(503).json({
      success: false,
      code: 'ADMIN_AUTH_NOT_CONFIGURED',
      error: 'Server administrator authentication is not configured.'
    });
  }

  const token = extractAdminTokenFromRequest(req);
  if (!token) {
    return res.status(401).json({
      success: false,
      code: 'ADMIN_AUTH_REQUIRED',
      error: 'Administrator authentication token is required.'
    });
  }

  const verified = verifyAdminToken(token);
  if (!verified.valid) {
    return res.status(403).json({
      success: false,
      code: verified.code || 'ADMIN_FORBIDDEN',
      error: verified.error || 'Unauthorized administrator access.'
    });
  }

  req.adminUser = verified.admin;
  next();
}

