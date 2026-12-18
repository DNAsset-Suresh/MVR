/**
 * MVR Official Website — Responsive Email Templates
 * Brand: MVR Official Website
 * Brand Slogan: Inspire • Empower • Transform
 * Typography: Dark Navy (#0B132B / #1E293B)
 * Accent: Subtle Regal Gold (#D97706 / #B45309)
 */

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Base email layout wrapper providing unified branding and mobile-responsive styling.
 */
function wrapEmailLayout({ previewText, title, subtitle, contentHtml }) {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <!--[if mso]>
  <style type="text/css">
    body, table, td { font-family: Arial, Helvetica, sans-serif !important; }
  </style>
  <![endif]-->
  <style type="text/css">
    body {
      margin: 0;
      padding: 0;
      background-color: #f1f5f9;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #1e293b;
      -webkit-font-smoothing: antialiased;
    }
    table { border-collapse: separate; }
    .email-container {
      max-width: 600px;
      margin: 32px auto;
      background-color: #ffffff;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid #e2e8f0;
      box-shadow: 0 4px 16px rgba(15, 23, 42, 0.06);
    }
    .header {
      background: linear-gradient(135deg, #071126 0%, #0b1d3a 100%);
      padding: 32px 28px;
      text-align: center;
      border-bottom: 3px solid #d97706;
    }
    .header-brand {
      color: #ffffff;
      font-size: 22px;
      font-weight: 700;
      letter-spacing: 0.5px;
      margin: 0;
    }
    .header-slogan {
      color: #d97706;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 1.5px;
      text-transform: uppercase;
      margin: 6px 0 0;
    }
    .header-speaker {
      color: #94a3b8;
      font-size: 13px;
      margin: 8px 0 0;
    }
    .body-content {
      padding: 32px 28px;
    }
    .greeting {
      font-size: 17px;
      font-weight: 600;
      color: #0f172a;
      margin: 0 0 12px;
    }
    .message-lead {
      font-size: 15px;
      line-height: 1.6;
      color: #334155;
      margin: 0 0 20px;
    }
    .badge {
      display: inline-block;
      padding: 6px 14px;
      border-radius: 9999px;
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .badge-amber {
      background-color: #fef3c7;
      color: #92400e;
      border: 1px solid #fde68a;
    }
    .badge-green {
      background-color: #dcfce7;
      color: #166534;
      border: 1px solid #bbf7d0;
    }
    .badge-blue {
      background-color: #e0f2fe;
      color: #075985;
      border: 1px solid #bae6fd;
    }
    .details-table {
      width: 100%;
      margin: 20px 0;
      border-collapse: collapse;
      background-color: #f8fafc;
      border-radius: 8px;
      overflow: hidden;
      border: 1px solid #e2e8f0;
    }
    .details-table td {
      padding: 12px 16px;
      font-size: 14px;
      line-height: 1.5;
      border-bottom: 1px solid #e2e8f0;
    }
    .details-table tr:last-child td {
      border-bottom: none;
    }
    .details-table .label {
      width: 35%;
      color: #64748b;
      font-weight: 600;
    }
    .details-table .value {
      width: 65%;
      color: #0f172a;
      font-weight: 500;
    }
    .callout {
      background-color: #fdf8f6;
      border-left: 4px solid #d97706;
      padding: 14px 16px;
      border-radius: 4px;
      margin: 24px 0 16px;
      font-size: 13px;
      line-height: 1.6;
      color: #451a03;
    }
    .footer {
      background-color: #f8fafc;
      padding: 24px 28px;
      text-align: center;
      border-top: 1px solid #e2e8f0;
      font-size: 12px;
      color: #64748b;
      line-height: 1.6;
    }
    .footer-signature {
      font-weight: 600;
      color: #0f172a;
      margin-bottom: 4px;
    }
    @media only screen and (max-width: 620px) {
      .email-container { margin: 12px; width: auto !important; }
      .header, .body-content, .footer { padding: 20px 18px !important; }
      .details-table td { padding: 10px 12px !important; font-size: 13px !important; }
    }
  </style>
</head>
<body>
  <div style="display: none; max-height: 0; overflow: hidden; opacity: 0;">
    ${escapeHtml(previewText || title)}
  </div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color: #f1f5f9;">
    <tr>
      <td align="center">
        <div class="email-container">
          <div class="header">
            <h1 class="header-brand">MVR Official Website</h1>
            <p class="header-slogan">Inspire • Empower • Transform</p>
            <p class="header-speaker">Madurai V. Ramakrishnan (MVR) • Keynote & Corporate Speaking Desk</p>
          </div>
          <div class="body-content">
            ${contentHtml}
          </div>
          <div class="footer">
            <div class="footer-signature">MVR Official Coordination Team</div>
            <div>Official Speaking Engagements • Corporate Leadership • Youth Summits</div>
            <div style="margin-top: 8px; color: #94a3b8;">
              This is an automated communication regarding your MVR official speaking request.
            </div>
          </div>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>
  `.trim();
}

/**
 * 1. Customer Booking Enquiry Confirmation Email
 * Sent when a customer submits a new booking enquiry.
 */
export function buildCustomerBookingEnquiryTemplate(booking) {
  const eventDateStr = String(booking.event_date || booking.eventDate || '').split('T')[0];
  const refCode = booking.reference_code || booking.referenceCode || 'PENDING';
  const organizer = booking.organizer_name || booking.organizerName || 'Valued Client';
  const service = booking.service_type || booking.serviceType || 'Keynote Speaking Session';
  const slot = booking.preferred_slot || booking.preferredSlot || 'To be coordinated';
  const format = booking.event_format || booking.eventFormat || 'On-site Keynote';
  const venue = [booking.organization, booking.city].filter(Boolean).join(', ') || booking.venue || 'To be confirmed';

  const previewText = `We received your speaking enquiry (${refCode}) for ${eventDateStr}. Our team is reviewing schedule availability.`;

  const contentHtml = `
    <div style="margin-bottom: 16px;">
      <span class="badge badge-amber">Booking Enquiry Received</span>
    </div>
    <div class="greeting">Dear ${escapeHtml(organizer)},</div>
    <p class="message-lead">
      Thank you for your interest in inviting <strong>Madurai V. Ramakrishnan (MVR)</strong>. We have received your speaking enquiry and our coordination desk is reviewing the schedule availability for your event.
    </p>

    <table class="details-table" role="presentation">
      <tr>
        <td class="label">Reference ID</td>
        <td class="value"><strong style="color: #0b132b;">${escapeHtml(refCode)}</strong></td>
      </tr>
      <tr>
        <td class="label">Event / Service</td>
        <td class="value">${escapeHtml(service)}</td>
      </tr>
      <tr>
        <td class="label">Requested Date</td>
        <td class="value">${escapeHtml(eventDateStr)}</td>
      </tr>
      <tr>
        <td class="label">Preferred Time</td>
        <td class="value">${escapeHtml(slot)}</td>
      </tr>
      <tr>
        <td class="label">Event Format</td>
        <td class="value">${escapeHtml(format)}</td>
      </tr>
      <tr>
        <td class="label">Venue / City</td>
        <td class="value">${escapeHtml(venue)}</td>
      </tr>
      <tr>
        <td class="label">Booking Fee</td>
        <td class="value">₹0 (Free booking enquiry request)</td>
      </tr>
    </table>

    <div class="callout">
      <strong>Next Steps:</strong> This email confirms that your enquiry is logged in our official booking system. Our team will review the travel schedule, venue logistics, and slot alignment, and contact you directly via phone or email to finalize confirmation.
    </div>

    <p style="font-size: 14px; color: #475569; margin: 16px 0 0;">
      If you have additional event details or urgent schedule updates, please reply directly to this email referencing <strong>${escapeHtml(refCode)}</strong>.
    </p>
  `;

  const html = wrapEmailLayout({
    previewText,
    title: `Speaking Enquiry Received — ${refCode}`,
    contentHtml
  });

  const text = [
    'MVR Official Website — Speaking Enquiry Received',
    'Brand Slogan: Inspire • Empower • Transform',
    'Speaker: Madurai V. Ramakrishnan (MVR)',
    '',
    `Dear ${organizer},`,
    '',
    'Thank you for your interest in inviting Madurai V. Ramakrishnan (MVR).',
    'We have successfully received your speaking enquiry. Our coordination desk is reviewing the schedule.',
    '',
    `Booking Reference: ${refCode}`,
    `Status: ENQUIRY RECEIVED (Under Review)`,
    `Service / Topic: ${service}`,
    `Requested Date: ${eventDateStr}`,
    `Preferred Time: ${slot}`,
    `Event Format: ${format}`,
    `Venue / City: ${venue}`,
    'Booking Enquiry Fee: ₹0 (Free confirmation enquiry)',
    '',
    'Next Steps:',
    'Our team will verify the schedule and contact you shortly to finalize details.',
    'For updates or questions, reply to this email quoting your reference number.',
    '',
    'Warm regards,',
    'MVR Official Coordination Team',
    'Inspire • Empower • Transform'
  ].join('\n');

  return { html, text, subject: `Speaking Enquiry Received — ${refCode} (${eventDateStr})` };
}

/**
 * 2. Admin New Booking Notification Email
 * Sent to the MVR administration desk when a customer submits an enquiry.
 */
export function buildAdminNewBookingTemplate(booking) {
  const eventDateStr = String(booking.event_date || booking.eventDate || '').split('T')[0];
  const refCode = booking.reference_code || booking.referenceCode || 'NEW-SUBMISSION';
  const organizer = booking.organizer_name || booking.organizerName || 'Not specified';
  const email = booking.email || 'Not specified';
  const phone = booking.phone || 'Not specified';
  const service = booking.service_type || booking.serviceType || 'Not specified';
  const slot = booking.preferred_slot || booking.preferredSlot || 'Not specified';
  const format = booking.event_format || booking.eventFormat || 'Not specified';
  const audience = booking.audience_size || booking.audienceSize || 'Not specified';
  const org = booking.organization || 'Not specified';
  const city = booking.city || 'Not specified';
  const notes = booking.theme_notes || booking.themeNotes || null;

  const previewText = `Action required: New speaking enquiry (${refCode}) from ${organizer} for ${eventDateStr}.`;

  const contentHtml = `
    <div style="margin-bottom: 16px;">
      <span class="badge badge-blue">New Booking Enquiry</span>
    </div>
    <div class="greeting">New Speaker Enquiry Received</div>
    <p class="message-lead">
      A client has submitted a new speaking enquiry through the MVR Official Website. Please review the booking details below.
    </p>

    <table class="details-table" role="presentation">
      <tr>
        <td class="label">Reference ID</td>
        <td class="value"><strong style="color: #0b132b;">${escapeHtml(refCode)}</strong></td>
      </tr>
      <tr>
        <td class="label">Client Name</td>
        <td class="value"><strong>${escapeHtml(organizer)}</strong></td>
      </tr>
      <tr>
        <td class="label">Email Address</td>
        <td class="value"><a href="mailto:${escapeHtml(email)}" style="color: #0284c7; text-decoration: none;">${escapeHtml(email)}</a></td>
      </tr>
      <tr>
        <td class="label">Phone Number</td>
        <td class="value"><a href="tel:${escapeHtml(phone)}" style="color: #0284c7; text-decoration: none;">${escapeHtml(phone)}</a></td>
      </tr>
      <tr>
        <td class="label">Organization</td>
        <td class="value">${escapeHtml(org)}</td>
      </tr>
      <tr>
        <td class="label">City / Location</td>
        <td class="value">${escapeHtml(city)}</td>
      </tr>
      <tr>
        <td class="label">Service / Topic</td>
        <td class="value">${escapeHtml(service)}</td>
      </tr>
      <tr>
        <td class="label">Event Date</td>
        <td class="value"><strong>${escapeHtml(eventDateStr)}</strong></td>
      </tr>
      <tr>
        <td class="label">Preferred Slot</td>
        <td class="value">${escapeHtml(slot)}</td>
      </tr>
      <tr>
        <td class="label">Event Format</td>
        <td class="value">${escapeHtml(format)}</td>
      </tr>
      <tr>
        <td class="label">Audience Size</td>
        <td class="value">${escapeHtml(audience)}</td>
      </tr>
      ${notes ? `<tr><td class="label">Notes / Theme</td><td class="value">${escapeHtml(notes)}</td></tr>` : ''}
    </table>

    <div class="callout">
      <strong>Action Required:</strong> Log in to the <a href="http://localhost:5173" style="color: #b45309; font-weight: 700;">Admin Console</a> to verify slot status or reach out to the client to confirm coordination details.
    </div>
  `;

  const html = wrapEmailLayout({
    previewText,
    title: `Admin Alert: New Booking Enquiry — ${refCode}`,
    contentHtml
  });

  const text = [
    'MVR Official Website — Admin Notification: New Booking Enquiry',
    '',
    `Reference ID: ${refCode}`,
    `Client Name: ${organizer}`,
    `Email: ${email}`,
    `Phone: ${phone}`,
    `Organization: ${org}`,
    `City: ${city}`,
    `Service: ${service}`,
    `Event Date: ${eventDateStr}`,
    `Preferred Slot: ${slot}`,
    `Format: ${format}`,
    `Audience: ${audience}`,
    notes ? `Notes: ${notes}` : '',
    '',
    'Action Required: Review in Admin Console and contact the client.'
  ].filter(Boolean).join('\n');

  return { html, text, subject: `[Admin Alert] New Speaking Enquiry — ${refCode} (${organizer})` };
}

/**
 * 3. Customer Booking Confirmed Email (After Admin Approval / Guaranteed Confirmation)
 */
export function buildCustomerBookingConfirmedTemplate(booking) {
  const eventDateStr = String(booking.event_date || booking.eventDate || '').split('T')[0];
  const refCode = booking.reference_code || booking.referenceCode || 'CONFIRMED';
  const organizer = booking.organizer_name || booking.organizerName || 'Valued Client';
  const service = booking.service_type || booking.serviceType || 'Keynote Speaking Session';
  const slot = booking.preferred_slot || booking.preferredSlot || 'Scheduled Slot';
  const venue = [booking.organization, booking.city].filter(Boolean).join(', ') || booking.venue || 'Venue';

  const previewText = `Your speaking engagement with MVR on ${eventDateStr} is confirmed (${refCode}).`;

  const contentHtml = `
    <div style="margin-bottom: 16px;">
      <span class="badge badge-green">Booking Confirmed</span>
    </div>
    <div class="greeting">Dear ${escapeHtml(organizer)},</div>
    <p class="message-lead">
      We are delighted to confirm that your speaking engagement with <strong>Madurai V. Ramakrishnan (MVR)</strong> has been officially confirmed on the speaker's master schedule.
    </p>

    <table class="details-table" role="presentation">
      <tr>
        <td class="label">Reference ID</td>
        <td class="value"><strong style="color: #0b132b;">${escapeHtml(refCode)}</strong></td>
      </tr>
      <tr>
        <td class="label">Service / Topic</td>
        <td class="value">${escapeHtml(service)}</td>
      </tr>
      <tr>
        <td class="label">Confirmed Date</td>
        <td class="value"><strong style="color: #166534;">${escapeHtml(eventDateStr)}</strong></td>
      </tr>
      <tr>
        <td class="label">Confirmed Time</td>
        <td class="value">${escapeHtml(slot)}</td>
      </tr>
      <tr>
        <td class="label">Venue / City</td>
        <td class="value">${escapeHtml(venue)}</td>
      </tr>
      <tr>
        <td class="label">Status</td>
        <td class="value"><strong style="color: #166534;">Confirmed & Reserved</strong></td>
      </tr>
    </table>

    <div class="callout">
      <strong>Speaker Preparation:</strong> Our technical and logistics coordinator will connect with you 5 days prior to the event to verify stage audio-visual requirements, keynote slides, and arrival schedule.
    </div>
  `;

  const html = wrapEmailLayout({
    previewText,
    title: `Speaking Engagement Confirmed — ${refCode}`,
    contentHtml
  });

  const text = [
    'MVR Official Website — Speaking Engagement Confirmed',
    'Speaker: Madurai V. Ramakrishnan (MVR)',
    '',
    `Dear ${organizer},`,
    '',
    `Your speaking engagement request has been officially CONFIRMED on the speaker's master calendar.`,
    '',
    `Reference ID: ${refCode}`,
    `Service: ${service}`,
    `Confirmed Date: ${eventDateStr}`,
    `Confirmed Time: ${slot}`,
    `Venue / City: ${venue}`,
    `Status: CONFIRMED & RESERVED`,
    '',
    'Our technical coordinator will connect with you prior to the event to verify audio/visual arrangements.',
    '',
    'Warm regards,',
    'MVR Official Coordination Team',
    'Inspire • Empower • Transform'
  ].join('\n');

  return { html, text, subject: `Speaking Engagement Confirmed — ${refCode} (${eventDateStr})` };
}

/**
 * 4. Booking Status Update Email (Rescheduled, Cancelled, or Note)
 */
export function buildBookingStatusUpdateTemplate(booking, newStatus = 'updated', updateNote = '') {
  const eventDateStr = String(booking.event_date || booking.eventDate || '').split('T')[0];
  const refCode = booking.reference_code || booking.referenceCode || 'BOOKING';
  const organizer = booking.organizer_name || booking.organizerName || 'Valued Client';
  const service = booking.service_type || booking.serviceType || 'Speaking Engagement';

  const previewText = `Status update for your speaking request (${refCode}): ${newStatus}.`;

  const contentHtml = `
    <div style="margin-bottom: 16px;">
      <span class="badge badge-blue">Status Update: ${escapeHtml(newStatus.toUpperCase())}</span>
    </div>
    <div class="greeting">Dear ${escapeHtml(organizer)},</div>
    <p class="message-lead">
      This is an official update regarding your speaking engagement booking reference <strong>${escapeHtml(refCode)}</strong>.
    </p>

    <table class="details-table" role="presentation">
      <tr>
        <td class="label">Reference ID</td>
        <td class="value"><strong>${escapeHtml(refCode)}</strong></td>
      </tr>
      <tr>
        <td class="label">Service</td>
        <td class="value">${escapeHtml(service)}</td>
      </tr>
      <tr>
        <td class="label">Event Date</td>
        <td class="value">${escapeHtml(eventDateStr)}</td>
      </tr>
      <tr>
        <td class="label">Updated Status</td>
        <td class="value"><strong>${escapeHtml(newStatus.toUpperCase())}</strong></td>
      </tr>
      ${updateNote ? `<tr><td class="label">Update Details</td><td class="value">${escapeHtml(updateNote)}</td></tr>` : ''}
    </table>

    <p style="font-size: 14px; color: #475569; margin: 16px 0 0;">
      If you have questions about this update, please reply directly to this email referencing <strong>${escapeHtml(refCode)}</strong>.
    </p>
  `;

  const html = wrapEmailLayout({
    previewText,
    title: `Booking Update — ${refCode}`,
    contentHtml
  });

  const text = [
    `MVR Official Website — Booking Status Update (${refCode})`,
    '',
    `Dear ${organizer},`,
    `Status has been updated to: ${newStatus.toUpperCase()}`,
    `Reference ID: ${refCode}`,
    `Service: ${service}`,
    `Event Date: ${eventDateStr}`,
    updateNote ? `Details: ${updateNote}` : '',
    '',
    'Warm regards,',
    'MVR Official Coordination Team'
  ].filter(Boolean).join('\n');

  return { html, text, subject: `Booking Status Update — ${refCode} (${newStatus.toUpperCase()})` };
}
