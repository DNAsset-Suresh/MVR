import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  setMockEmailTransporter,
  resetMockEmailTransporter,
  isEmailConfigured,
  sendEmail,
  sendBookingEnquiryEmails,
  sendBookingConfirmationEmail,
  sendBookingApprovedConfirmedEmail,
  sendBookingStatusUpdateEmail,
  testSmtpConnection
} from '../src/services/emailService.js';
import {
  escapeHtml,
  buildCustomerBookingEnquiryTemplate,
  buildAdminNewBookingTemplate,
  buildCustomerBookingConfirmedTemplate,
  buildBookingStatusUpdateTemplate
} from '../src/services/emailTemplates.js';
import { getSmtpConfigStatus } from '../src/config/email.js';
import { app } from '../src/app.js';
import { issueAdminToken } from '../src/services/adminAuthService.js';

describe('Gmail SMTP Integration & Email Service Suite', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    resetMockEmailTransporter();
  });

  afterEach(() => {
    resetMockEmailTransporter();
    process.env = { ...originalEnv };
  });

  test('HTML Escaping prevents script injection and unescaped HTML', () => {
    const malicious = '<script>alert("xss")</script> & "quotes" \'apostrophe\'';
    const escaped = escapeHtml(malicious);
    assert.ok(!escaped.includes('<script>'));
    assert.ok(escaped.includes('&lt;script&gt;'));
    assert.ok(escaped.includes('&amp;'));
    assert.ok(escaped.includes('&quot;'));
    assert.ok(escaped.includes('&#039;'));
  });

  test('Customer Booking Enquiry Template contains all required fields and MVR branding', () => {
    const mockBooking = {
      reference_code: 'INSP-2026-TEST1',
      organizer_name: 'Dr. Anita Sharma',
      service_type: 'Corporate Workshops',
      event_date: '2026-12-15',
      preferred_slot: '10:00 AM - 01:00 PM',
      event_format: 'On-site Leadership Summit',
      organization: 'Apex Global Technologies',
      city: 'Chennai',
      email: 'anita@apexglobal.org'
    };

    const template = buildCustomerBookingEnquiryTemplate(mockBooking);
    assert.ok(template.subject.includes('INSP-2026-TEST1'));
    assert.ok(template.subject.includes('2026-12-15'));
    assert.ok(template.html.includes('Dr. Anita Sharma'));
    assert.ok(template.html.includes('INSP-2026-TEST1'));
    assert.ok(template.html.includes('Corporate Workshops'));
    assert.ok(template.html.includes('Inspire • Empower • Transform'));
    assert.ok(template.html.includes('MVR Official Coordination Team'));
    assert.ok(template.text.includes('Dr. Anita Sharma'));
  });

  test('Admin Notification Template contains complete client contact and event specifics', () => {
    const mockBooking = {
      reference_code: 'INSP-2026-ADM1',
      organizer_name: 'Rajesh Kumar',
      email: 'rajesh@kumartech.in',
      phone: '+91 98765 43210',
      service_type: 'Youth Motivation',
      event_date: '2026-11-28',
      preferred_slot: '05:30 PM - 08:30 PM',
      event_format: 'College Auditorium',
      audience_size: '1200+ Students',
      organization: 'National Institute of Tech',
      city: 'Madurai',
      theme_notes: 'Focus on future courage and career perseverance'
    };

    const template = buildAdminNewBookingTemplate(mockBooking);
    assert.ok(template.subject.includes('[Admin Alert]'));
    assert.ok(template.subject.includes('INSP-2026-ADM1'));
    assert.ok(template.html.includes('Rajesh Kumar'));
    assert.ok(template.html.includes('rajesh@kumartech.in'));
    assert.ok(template.html.includes('+91 98765 43210'));
    assert.ok(template.html.includes('1200+ Students'));
    assert.ok(template.html.includes('National Institute of Tech'));
    assert.ok(template.html.includes('Focus on future courage'));
  });

  test('Reusable sendEmail validates email addresses and sends via transporter', async () => {
    const sentMails = [];
    const mockTransporter = {
      sendMail: async (mailOptions) => {
        sentMails.push(mailOptions);
        return { messageId: 'msg-test-123', accepted: [mailOptions.to] };
      }
    };
    setMockEmailTransporter(mockTransporter);

    // Invalid email rejected
    const invalidResult = await sendEmail({
      to: 'invalid-email-address',
      subject: 'Test',
      text: 'Test content'
    });
    assert.equal(invalidResult.success, false);
    assert.ok(invalidResult.error.includes('Invalid recipient'));

    // Valid email succeeds
    const validResult = await sendEmail({
      to: 'client@example.com',
      subject: 'Booking Inquiry',
      text: 'Hello MVR',
      html: '<p>Hello MVR</p>'
    });
    assert.equal(validResult.success, true);
    assert.equal(validResult.messageId, 'msg-test-123');
    assert.equal(sentMails.length, 1);
    assert.equal(sentMails[0].to, 'client@example.com');
  });

  test('sendBookingEnquiryEmails dispatches both customer and admin emails', async () => {
    const sentMails = [];
    const mockTransporter = {
      sendMail: async (mailOptions) => {
        sentMails.push(mailOptions);
        return { messageId: `msg-${Date.now()}-${Math.random()}`, accepted: [mailOptions.to] };
      }
    };
    setMockEmailTransporter(mockTransporter);

    process.env.SMTP_HOST = 'smtp.gmail.com';
    process.env.SMTP_USER = 'official@mvr.org';
    process.env.SMTP_PASSWORD = 'apppassword1234';
    process.env.ADMIN_EMAIL = 'admin@mvr.org';

    const booking = {
      reference_code: 'INSP-2026-MULTI1',
      organizer_name: 'Kavitha R',
      email: 'kavitha@chennai.org',
      phone: '+91 91234 56789',
      service_type: 'Team Building',
      event_date: '2026-12-20',
      preferred_slot: '10:00 AM - 01:00 PM',
      event_format: 'Corporate Retreat',
      organization: 'Chennai Tech Hub',
      city: 'Chennai'
    };

    const delivery = await sendBookingEnquiryEmails(booking);
    assert.equal(delivery.attempted, true);
    assert.equal(delivery.customerEmailSent, true);
    assert.equal(delivery.adminEmailSent, true);
    assert.equal(delivery.status, 'sent');
    assert.equal(sentMails.length, 2);

    // One to customer, one to admin
    const recipients = sentMails.map((m) => m.to);
    assert.ok(recipients.includes('kavitha@chennai.org'));
    assert.ok(recipients.includes('admin@mvr.org'));
  });

  test('SMTP failure returns clean non-fatal error without throwing', async () => {
    const mockFailingTransporter = {
      sendMail: async () => {
        throw new Error('ETIMEDOUT: Connection to smtp.gmail.com timed out');
      }
    };
    setMockEmailTransporter(mockFailingTransporter);

    process.env.SMTP_HOST = 'smtp.gmail.com';
    process.env.SMTP_USER = 'official@mvr.org';
    process.env.SMTP_PASSWORD = 'apppassword1234';
    process.env.ADMIN_EMAIL = 'admin@mvr.org';

    const booking = {
      reference_code: 'INSP-2026-FAIL1',
      organizer_name: 'Failing Test',
      email: 'client@failtest.com',
      service_type: 'Youth Motivation',
      event_date: '2026-12-22'
    };

    const delivery = await sendBookingEnquiryEmails(booking);
    assert.equal(delivery.attempted, true);
    assert.equal(delivery.customerEmailSent, false);
    assert.equal(delivery.status, 'failed');
    assert.ok(delivery.error.includes('ETIMEDOUT'));
  });

  test('SMTP Connection Test verifies successfully with mock', async () => {
    const mockTransporter = {
      verify: async () => true
    };
    setMockEmailTransporter(mockTransporter);

    process.env.SMTP_HOST = 'smtp.gmail.com';
    process.env.SMTP_USER = 'test@gmail.com';
    process.env.SMTP_PASSWORD = 'pass';

    const conn = await testSmtpConnection();
    assert.equal(conn.success, true);
    assert.equal(conn.verified, true);
  });

  test('Safe SMTP status never reveals password', () => {
    process.env.SMTP_HOST = 'smtp.gmail.com';
    process.env.SMTP_PORT = '587';
    process.env.SMTP_USER = 'mvr@gmail.com';
    process.env.SMTP_PASSWORD = 'secret_password_here';

    const status = getSmtpConfigStatus();
    assert.equal(status.configured, true);
    assert.equal(status.host, 'smtp.gmail.com');
    assert.equal(status.port, 587);
    assert.equal(status.userConfigured, true);
    assert.equal(status.passConfigured, true);
    // Ensure password is not present in status object
    assert.equal(status.password, undefined);
    assert.equal(status.pass, undefined);
  });

  test('Protected /api/admin/email/status and /test enforce authorization', async () => {
    process.env.ADMIN_EMAIL = 'admin@inspireup.com';
    process.env.ADMIN_AUTH_SECRET = '0123456789abcdef0123456789abcdef';
    process.env.SMTP_HOST = 'smtp.gmail.com';
    process.env.SMTP_USER = 'official@mvr.org';
    process.env.SMTP_PASSWORD = 'apppassword1234';

    const mockTransporter = {
      verify: async () => true,
      sendMail: async (opts) => ({ messageId: 'admin-test-id', accepted: [opts.to] })
    };
    setMockEmailTransporter(mockTransporter);

    const server = app.listen(0);
    const port = server.address().port;

    try {
      // 1. Unauthenticated requests are rejected with 401
      const unauthStatus = await fetch(`http://localhost:${port}/api/admin/email/status`);
      assert.equal(unauthStatus.status, 401);

      const unauthTest = await fetch(`http://localhost:${port}/api/admin/email/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sendTestMessage: true })
      });
      assert.equal(unauthTest.status, 401);

      // 2. Authenticated requests with valid bearer token succeed
      const { token } = issueAdminToken({ email: 'admin@inspireup.com' });

      const authStatus = await fetch(`http://localhost:${port}/api/admin/email/status`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      assert.equal(authStatus.status, 200);
      const statusData = await authStatus.json();
      assert.equal(statusData.success, true);
      assert.equal(statusData.smtp.configured, true);

      // 3. Test verification without sending
      const authTestNoSend = await fetch(`http://localhost:${port}/api/admin/email/test`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ sendTestMessage: false })
      });
      assert.equal(authTestNoSend.status, 200);
      const noSendData = await authTestNoSend.json();
      assert.equal(noSendData.success, true);
      assert.equal(noSendData.connectionVerified, true);
      assert.equal(noSendData.testEmailSent, false);

      // 4. Test verification with sending
      const authTestSend = await fetch(`http://localhost:${port}/api/admin/email/test`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ sendTestMessage: true, targetEmail: 'admin@inspireup.com' })
      });
      assert.equal(authTestSend.status, 200);
      const sendData = await authTestSend.json();
      assert.equal(sendData.success, true);
      assert.equal(sendData.connectionVerified, true);
      assert.equal(sendData.testEmailSent, true);
      assert.equal(sendData.messageId, 'admin-test-id');
    } finally {
      server.close();
    }
  });
});
