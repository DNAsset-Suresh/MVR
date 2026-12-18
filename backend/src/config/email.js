import nodemailer from 'nodemailer';
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

// Ensure environment is loaded independently
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });
dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });

let mockTransporter = null;
let activeTransporter = null;

/**
 * Sets a mock transporter for deterministic unit testing without contacting real SMTP servers.
 */
export function setMockTransporter(transporter) {
  mockTransporter = transporter;
}

/**
 * Checks whether an injected mock transporter is currently active.
 */
export function hasMockTransporter() {
  return Boolean(mockTransporter);
}

/**
 * Clears any active mock transporter.
 */
export function resetMockTransporter() {
  mockTransporter = null;
}

/**
 * Validates whether a configuration string is non-empty and non-placeholder.
 */
function isRealValue(val) {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('your_') || trimmed.includes('<') || trimmed.includes('replace_with_')) {
    return false;
  }
  return true;
}

/**
 * Checks whether SMTP credentials required for email delivery are configured.
 */
export function isSmtpConfigured() {
  if (mockTransporter) return true;
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD || process.env.SMTP_PASS;
  return isRealValue(host) && isRealValue(user) && isRealValue(pass);
}

/**
 * Returns safe SMTP configuration status without exposing credentials.
 */
export function getSmtpConfigStatus() {
  const configured = isSmtpConfigured();
  return {
    configured,
    host: process.env.SMTP_HOST || 'not_configured',
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true',
    userConfigured: Boolean(isRealValue(process.env.SMTP_USER)),
    passConfigured: Boolean(isRealValue(process.env.SMTP_PASSWORD || process.env.SMTP_PASS)),
    fromName: process.env.EMAIL_FROM_NAME || 'MVR Official Website',
    fromAddress: process.env.EMAIL_FROM_ADDRESS || process.env.SMTP_USER || null
  };
}

/**
 * Creates or returns the reusable Nodemailer transporter instance.
 */
export function getEmailTransporter() {
  if (mockTransporter) {
    return mockTransporter;
  }

  const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true';
  const user = (process.env.SMTP_USER || '').trim();
  const rawPass = process.env.SMTP_PASSWORD || process.env.SMTP_PASS || '';
  // Gmail app passwords can include spaces like "nvyw zwvy jwyw yyzi"
  const pass = rawPass.replace(/\s+/g, '');

  if (!activeTransporter) {
    activeTransporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000
    });
  }

  return activeTransporter;
}

/**
 * Safely verifies connection and authentication to the SMTP server.
 * Returns an informative status object without leaking credentials.
 */
export async function verifySmtpConnection() {
  if (!isSmtpConfigured() && !mockTransporter) {
    return {
      success: false,
      configured: false,
      error: 'SMTP credentials are not configured in environment variables (see .env.example).'
    };
  }

  try {
    const transporter = getEmailTransporter();
    const verified = await transporter.verify();
    return {
      success: true,
      configured: true,
      verified: Boolean(verified),
      message: 'SMTP connection and authentication verified successfully.'
    };
  } catch (err) {
    console.error('[SMTP Verification Notice]:', err.message);
    return {
      success: false,
      configured: true,
      error: `SMTP connection failed: ${err.message}`
    };
  }
}

export default getEmailTransporter;
