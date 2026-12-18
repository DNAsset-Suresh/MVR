import {
  getEmailTransporter,
  isSmtpConfigured,
  setMockTransporter,
  resetMockTransporter,
  hasMockTransporter,
  verifySmtpConnection
} from '../config/email.js';
import {
  buildCustomerBookingEnquiryTemplate,
  buildAdminNewBookingTemplate,
  buildCustomerBookingConfirmedTemplate,
  buildBookingStatusUpdateTemplate
} from './emailTemplates.js';

/**
 * Sets a mock transporter for unit/integration tests so real SMTP servers are not contacted.
 */
export function setMockEmailTransporter(transporter) {
  setMockTransporter(transporter);
}

/**
 * Clears any injected mock transporter.
 */
export function resetMockEmailTransporter() {
  resetMockTransporter();
}

/**
 * Checks whether SMTP settings required to send emails are configured.
 */
export function isEmailConfigured() {
  return isSmtpConfigured();
}

/**
 * Verifies live SMTP connectivity without exposing credentials.
 */
export async function testSmtpConnection() {
  return verifySmtpConnection();
}

/**
 * Validates basic email syntax.
 */
function isValidEmail(email) {
  if (!email || typeof email !== 'string') return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Core reusable email sender.
 *
 * @param {object} params
 * @param {string} params.to - Recipient email
 * @param {string} params.subject - Email subject
 * @param {string} params.text - Plain text content
 * @param {string} params.html - HTML content
 * @param {string} [params.replyTo] - Reply-to email
 * @param {string} [params.bcc] - BCC email
 * @returns {Promise<{ success: boolean, messageId?: string, error?: string }>}
 */
export async function sendEmail({ to, subject, text, html, replyTo, bcc }) {
  if (!isValidEmail(to)) {
    return { success: false, error: `Invalid recipient email address: '${to}'` };
  }

  const fromName = process.env.EMAIL_FROM_NAME || 'MVR Official Website';
  const fromAddress = process.env.EMAIL_FROM_ADDRESS || process.env.SMTP_USER;
  const from = fromAddress ? `"${fromName}" <${fromAddress}>` : undefined;

  const mailOptions = {
    from,
    to: to.trim(),
    subject,
    text,
    html
  };

  if (replyTo && isValidEmail(replyTo)) {
    mailOptions.replyTo = replyTo.trim();
  }
  if (bcc && isValidEmail(bcc)) {
    mailOptions.bcc = bcc.trim();
  }

  try {
    const transporter = getEmailTransporter();
    const info = await transporter.sendMail(mailOptions);
    return {
      success: true,
      messageId: info?.messageId || null,
      accepted: info?.accepted || [to]
    };
  } catch (err) {
    console.error('[Email Send Error]:', err.message);
    return {
      success: false,
      error: err.message
    };
  }
}

/**
 * Dispatches both Customer Confirmation Enquiry email and Admin Notification email
 * when a customer submits a booking inquiry.
 * Non-blocking: will never throw an unhandled error or break an already-committed database booking.
 *
 * @param {object} booking
 * @param {object} [options]
 * @returns {Promise<{ attempted: boolean, customerEmailSent: boolean, adminEmailSent: boolean, status: string, error?: string }>}
 */
export async function sendBookingEnquiryEmails(booking, options = {}) {
  const { isDuplicate = false, skipRealSmtp = false } = options;

  if (isDuplicate) {
    return {
      attempted: false,
      customerEmailSent: false,
      adminEmailSent: false,
      status: 'skipped_duplicate',
      recipient: booking?.email || null,
      message: 'Booking enquiry was already submitted earlier; duplicate email skipped.'
    };
  }

  if (!booking || !booking.email) {
    return {
      attempted: false,
      customerEmailSent: false,
      adminEmailSent: false,
      status: 'not_attempted',
      message: 'No recipient email address present on booking.'
    };
  }

  const useMock = hasMockTransporter();
  const runningInTestHarness = Boolean(process.env.NODE_TEST_CONTEXT) || process.env.NODE_ENV === 'test';

  if (!useMock && (skipRealSmtp || runningInTestHarness)) {
    return {
      attempted: false,
      customerEmailSent: false,
      adminEmailSent: false,
      status: 'skipped_in_test',
      recipient: booking.email,
      message: 'Email sending skipped during test execution.'
    };
  }

  if (!useMock && !isEmailConfigured()) {
    return {
      attempted: false,
      customerEmailSent: false,
      adminEmailSent: false,
      status: 'not_configured',
      recipient: booking.email,
      message: 'SMTP email credentials are not configured on the server.'
    };
  }

  const adminEmail = (process.env.ADMIN_EMAIL || '').trim();
  const customerTemplate = buildCustomerBookingEnquiryTemplate(booking);
  const adminTemplate = buildAdminNewBookingTemplate(booking);

  // 1. Send Customer Confirmation Email
  const customerResult = await sendEmail({
    to: booking.email,
    subject: customerTemplate.subject,
    text: customerTemplate.text,
    html: customerTemplate.html,
    replyTo: adminEmail || undefined
  });

  // 2. Send Admin Notification Email (if admin email is configured and distinct or forced)
  let adminResult = { success: false };
  if (adminEmail && isValidEmail(adminEmail) && (adminEmail.toLowerCase() !== booking.email.toLowerCase() || options.forceAdminSend || useMock)) {
    adminResult = await sendEmail({
      to: adminEmail,
      subject: adminTemplate.subject,
      text: adminTemplate.text,
      html: adminTemplate.html,
      replyTo: booking.email
    });
  }

  const bothSucceeded = customerResult.success && (adminEmail ? adminResult.success : true);
  const partialSucceeded = customerResult.success || adminResult.success;

  return {
    attempted: true,
    customerEmailSent: Boolean(customerResult.success),
    adminEmailSent: Boolean(adminResult.success),
    status: bothSucceeded ? 'sent' : (partialSucceeded ? 'partial' : 'failed'),
    messageId: customerResult.messageId || adminResult.messageId || null,
    recipient: booking.email,
    adminRecipient: adminEmail || null,
    error: customerResult.error || adminResult.error || undefined,
    message: bothSucceeded
      ? `Booking confirmation email sent to ${booking.email} and admin notified at ${adminEmail}.`
      : (partialSucceeded
        ? `Partial email delivery: customer=${customerResult.success}, admin=${adminResult.success}.`
        : `Email delivery failed: ${customerResult.error || 'SMTP server error'}`)
  };
}

/**
 * Backward-compatible booking confirmation email delivery function.
 * Matches existing booking service expectations, providing acceptedForDelivery,
 * deliveryVerified, and resilient non-fatal delivery semantics.
 */
export async function sendBookingConfirmationEmail(booking, options = {}) {
  const { isDuplicate = false, skipRealSmtp = false } = options;

  if (isDuplicate) {
    return {
      attempted: false,
      sent: false,
      acceptedForDelivery: false,
      deliveryVerified: false,
      status: 'skipped_duplicate',
      recipient: booking?.email || null,
      message: 'Booking was already confirmed earlier; duplicate email skipped.'
    };
  }

  if (!booking || !booking.email) {
    return {
      attempted: false,
      sent: false,
      acceptedForDelivery: false,
      deliveryVerified: false,
      status: 'not_attempted',
      message: 'No recipient email address present on booking.'
    };
  }

  const useMock = hasMockTransporter();
  const runningInTestHarness = Boolean(process.env.NODE_TEST_CONTEXT) || process.env.NODE_ENV === 'test';

  if (!useMock && (skipRealSmtp || runningInTestHarness)) {
    return {
      attempted: false,
      sent: false,
      acceptedForDelivery: false,
      deliveryVerified: false,
      status: 'skipped_in_test',
      recipient: booking.email,
      message: 'Confirmation email sending skipped during test execution.'
    };
  }

  if (!useMock && !isEmailConfigured()) {
    return {
      attempted: false,
      sent: false,
      acceptedForDelivery: false,
      deliveryVerified: false,
      status: 'not_configured',
      recipient: booking.email,
      message: 'SMTP email credentials are not configured on the server.'
    };
  }

  const adminEmail = (process.env.ADMIN_EMAIL || '').trim();
  const customerTemplate = buildCustomerBookingEnquiryTemplate(booking);

  try {
    const transporter = getEmailTransporter();
    const fromName = process.env.EMAIL_FROM_NAME || 'MVR Official Website';
    const fromAddress = process.env.EMAIL_FROM_ADDRESS || process.env.SMTP_USER;
    const from = fromAddress ? `"${fromName}" <${fromAddress}>` : undefined;

    const mailOptions = {
      from,
      to: booking.email.trim(),
      subject: customerTemplate.subject,
      text: customerTemplate.text,
      html: customerTemplate.html
    };

    if (adminEmail && isValidEmail(adminEmail) && adminEmail.toLowerCase() !== String(booking.email || '').toLowerCase()) {
      mailOptions.bcc = adminEmail;
      mailOptions.replyTo = adminEmail;
    }

    const info = await transporter.sendMail(mailOptions);
    const acceptedRecipients = Array.isArray(info?.accepted) && info.accepted.length > 0
      ? info.accepted
      : [booking.email];

    let adminNotified = Boolean(adminEmail);

    // In real non-mock production, also send the dedicated admin alert template if admin email is configured
    if (!useMock && adminEmail && isValidEmail(adminEmail)) {
      try {
        const adminTemplate = buildAdminNewBookingTemplate(booking);
        await transporter.sendMail({
          from,
          to: adminEmail,
          subject: adminTemplate.subject,
          text: adminTemplate.text,
          html: adminTemplate.html,
          replyTo: booking.email.trim()
        });
      } catch (adminErr) {
        console.error('[Admin Notification Delivery Notice]:', adminErr.message);
      }
    }

    return {
      attempted: true,
      sent: true,
      acceptedForDelivery: true,
      deliveryVerified: false,
      status: 'sent',
      messageId: info?.messageId || null,
      acceptedRecipients,
      recipient: booking.email,
      adminNotified,
      message: `Confirmation email accepted for sending to ${booking.email} (SMTP queued; final inbox delivery is not independently verified).`
    };
  } catch (err) {
    console.error('[Email Delivery Error]:', err.message);
    return {
      attempted: true,
      sent: false,
      acceptedForDelivery: false,
      deliveryVerified: false,
      status: 'failed',
      recipient: booking.email,
      adminNotified: false,
      error: err.message,
      message: 'Booking confirmed, but confirmation email failed to send.'
    };
  }
}

/**
 * Sends a booking status update notification to the customer.
 */
export async function sendBookingStatusUpdateEmail(booking, newStatus, updateNote = '', options = {}) {
  if (!isEmailConfigured() || !booking?.email) {
    return { attempted: false, sent: false, status: 'skipped' };
  }
  const template = buildBookingStatusUpdateTemplate(booking, newStatus, updateNote);
  const result = await sendEmail({
    to: booking.email,
    subject: template.subject,
    text: template.text,
    html: template.html,
    replyTo: process.env.ADMIN_EMAIL || undefined
  });
  return {
    attempted: true,
    sent: result.success,
    status: result.success ? 'sent' : 'failed',
    error: result.error
  };
}

/**
 * Sends an official booking confirmed email (e.g., following administrative approval).
 */
export async function sendBookingApprovedConfirmedEmail(booking, options = {}) {
  if (!isEmailConfigured() || !booking?.email) {
    return { attempted: false, sent: false, status: 'skipped' };
  }
  const template = buildCustomerBookingConfirmedTemplate(booking);
  const result = await sendEmail({
    to: booking.email,
    subject: template.subject,
    text: template.text,
    html: template.html,
    replyTo: process.env.ADMIN_EMAIL || undefined
  });
  return {
    attempted: true,
    sent: result.success,
    status: result.success ? 'sent' : 'failed',
    error: result.error
  };
}
