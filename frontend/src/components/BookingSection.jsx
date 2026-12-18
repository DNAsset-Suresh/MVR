import React, { useState, useEffect } from 'react';
import { jsPDF } from 'jspdf';
import { IconClose, IconCheck, IconAlertCircle, IconDownload } from './Icons';

const API_BASE_URL = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL)
  ? import.meta.env.VITE_API_URL
  : 'http://localhost:5005';

const OFFICIAL_SERVICES = [
  'Corporate Workshops',
  'Youth Motivation',
  'Team Building'
];

function getTodayISTDateString() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

function getDefaultUpcomingISTDateString(daysAhead = 3) {
  const todayStr = getTodayISTDateString();
  const base = new Date(`${todayStr}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + daysAhead);
  return base.toISOString().slice(0, 10);
}

export const BookingSection = () => {
  const todayIST = getTodayISTDateString();
  const [formData, setFormData] = useState({
    serviceType: '',
    eventDate: getDefaultUpcomingISTDateString(3),
    preferredSlot: 'First Slot',
    eventFormat: 'In-Person Address',
    audienceSize: '100 - 500 Attendees',
    organizerName: '',
    email: '',
    phone: '',
    organization: '',
    city: '',
    themeNotes: ''
  });

  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [formErrors, setFormErrors] = useState({});
  const [syncedFromCalendar, setSyncedFromCalendar] = useState(null);
  const [checkingAvail, setCheckingAvail] = useState(false);
  const [inlineAvailFeedback, setInlineAvailFeedback] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [bookingSuccessData, setBookingSuccessData] = useState(null);
  const [bookingError, setBookingError] = useState(null);
  const [downloadSuccess, setDownloadSuccess] = useState(false);


  // Listen for slot selection from the Availability Calendar above
  useEffect(() => {
    const handleSlotSelect = (e) => {
      const { date, slot } = e.detail || {};
      if (date) {
        setFormData((prev) => ({
          ...prev,
          eventDate: date,
          ...(slot ? { preferredSlot: slot } : {})
        }));
        setSyncedFromCalendar({ date, slot });
      }
    };
    window.addEventListener('selectBookingSlot', handleSlotSelect);
    return () => window.removeEventListener('selectBookingSlot', handleSlotSelect);
  }, []);

  // Listen for live availability updates to clear or re-check stale feedback
  useEffect(() => {
    const handleAvailabilityChange = () => {
      setInlineAvailFeedback((prev) => {
        if (!prev) return null;
        return {
          type: 'error',
          message: 'Availability just updated on the schedule — click Check to re-verify your selected date.'
        };
      });
    };
    window.addEventListener('mvr-availability-updated', handleAvailabilityChange);
    return () => window.removeEventListener('mvr-availability-updated', handleAvailabilityChange);
  }, []);

  const slotOptions = [
    'First Slot',
    'Second Slot'
  ];

  const formatOptions = ['In-Person Address', 'Virtual Global Summit', 'Hybrid Event'];

  const audienceOptions = [
    'Under 100 Attendees',
    '100 - 500 Attendees',
    '500 - 1,500 Attendees',
    '2,000+ Major Convention'
  ];

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (formErrors[name]) {
      setFormErrors((prev) => ({ ...prev, [name]: null }));
    }
  };

  const validateForm = () => {
    const errors = {};
    if (!formData.serviceType.trim()) errors.serviceType = 'Please select an official speaking service';
    if (!formData.organizerName.trim()) errors.organizerName = 'Organizer Name is required';
    if (!formData.email.trim()) {
      errors.email = 'Email address is required';
    } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
      errors.email = 'Please enter a valid email address';
    }
    if (!formData.phone.trim()) errors.phone = 'Contact phone number is required';
    if (!formData.organization.trim()) errors.organization = 'Organization or Institution name is required';
    if (!formData.city.trim()) errors.city = 'Event city or venue location is required';

    const todayStr = getTodayISTDateString();
    if (!formData.eventDate) {
      errors.eventDate = 'Event date is required';
    } else if (formData.eventDate < todayStr) {
      errors.eventDate = 'Target event date cannot be in the past. Please choose today or a future date.';
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleCheckDateAvailability = async () => {
    const targetDate = formData.eventDate;
    const todayStr = getTodayISTDateString();

    if (!targetDate) {
      setInlineAvailFeedback({
        type: 'error',
        message: 'Please choose an event date first.'
      });
      return;
    }

    if (targetDate < todayStr) {
      setInlineAvailFeedback({
        type: 'error',
        message: `Date is in the past. Only dates on or after ${todayStr} are eligible for booking.`
      });
      return;
    }

    setCheckingAvail(true);
    setInlineAvailFeedback(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/availability?date=${encodeURIComponent(targetDate)}`, {
        cache: 'no-store'
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data || !data.success || data.lookupFailed) {
        setInlineAvailFeedback({
          type: 'error',
          message: data?.error || `Failed to verify live availability for ${targetDate}. Please retry.`
        });
        return;
      }

      if (!data.dbConnected || !data.availabilityVerified) {
        setInlineAvailFeedback({
          type: 'error',
          message: data.message || 'Live booking schedule is currently unavailable.'
        });
        return;
      }

      const summary = data.daySummary;
      if (summary?.calendarColor === 'green') {
        const openCount = summary.availableSlots?.length || 0;
        const labels = (summary.availableSlots || [])
          .map((s) => {
            const raw = s.label || s.slot_time || '';
            const clean = raw.replace(/\s*\([^)]*\)/g, '').replace(/\s*[-–—]\s*\d{1,2}:\d{2}.*$/i, '').trim();
            if (/^\d{1,2}:\d{2}/.test(clean)) {
              return (clean.includes('05:30') || clean.includes('5:30')) ? 'Second Slot' : 'First Slot';
            }
            return clean;
          })
          .filter(Boolean)
          .join(', ');
        setInlineAvailFeedback({
          type: 'success',
          message: `✓ Available: ${openCount} open slot${openCount === 1 ? '' : 's'} on ${targetDate}${labels ? ` (${labels})` : ''}.`
        });
      } else if (summary?.calendarColor === 'red') {
        setInlineAvailFeedback({
          type: 'error',
          message: `Booked: All slots on ${targetDate} are already fully booked.`
        });
      } else {
        setInlineAvailFeedback({
          type: 'error',
          message: `Unavailable: ${summary?.statusReason || `${targetDate} is not open for booking.`}`
        });
      }
    } catch {
      setInlineAvailFeedback({
        type: 'error',
        message: 'Could not connect to availability server to check this date. Please retry.'
      });
    } finally {
      setCheckingAvail(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (validateForm()) {
      setBookingError(null);
      setBookingSuccessData(null);
      setPreviewModalOpen(true);
    }
  };

  const handleConfirmBooking = async () => {
    setIsSubmitting(true);
    setBookingError(null);

    const idempotencyKey = `bk_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

    const combinedNotes = formData.themeNotes ? formData.themeNotes.trim() : '';

    try {
      const response = await fetch(`${API_BASE_URL}/api/bookings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          serviceType: formData.serviceType,
          eventDate: formData.eventDate,
          preferredSlot: formData.preferredSlot,
          eventFormat: formData.eventFormat,
          audienceSize: formData.audienceSize,
          organizerName: formData.organizerName.trim(),
          email: formData.email.trim(),
          phone: formData.phone.trim(),
          organization: formData.organization.trim(),
          city: formData.city.trim(),
          themeNotes: combinedNotes,
          idempotencyKey
        }),
      });

      const data = await response.json().catch(() => null);

      if (response.ok && data?.success) {
        const confirmedRef = data.booking?.reference_code || 'CONFIRMED';

        try {
          const storedInquiries = JSON.parse(localStorage.getItem('mvr_booking_inquiries') || '[]');
          const newInquiry = {
            referenceCode: confirmedRef,
            serviceType: formData.serviceType,
            eventDate: formData.eventDate,
            preferredSlot: formData.preferredSlot,
            eventFormat: formData.eventFormat,
            audienceSize: formData.audienceSize,
            organizerName: formData.organizerName.trim(),
            email: formData.email.trim(),
            phone: formData.phone.trim(),
            organization: formData.organization.trim(),
            city: formData.city.trim(),
            themeNotes: combinedNotes,
            status: 'Confirmed',
            createdAt: new Date().toISOString()
          };
          const updatedInquiries = [newInquiry, ...storedInquiries.filter((i) => i.referenceCode !== confirmedRef)].slice(0, 50);
          localStorage.setItem('mvr_booking_inquiries', JSON.stringify(updatedInquiries));
          window.dispatchEvent(new CustomEvent('mvr-bookings-updated', { detail: updatedInquiries }));
        } catch (err) {
          console.warn('Could not cache booking inquiry:', err);
        }

        window.dispatchEvent(new CustomEvent('mvr-availability-updated', {
          detail: {
            type: 'booking_created',
            date: formData.eventDate,
            version: data.availabilityVersion
          }
        }));

        setBookingSuccessData({
          referenceCode: confirmedRef,
          status: 'Confirmed',
          dbPersisted: true,
          applicablePriceInr: data.applicablePriceInr ?? 0,
          emailDelivery: data.emailDelivery || null,
          message: data.message || 'Your speaking session has been successfully booked in our calendar.'
        });
      } else {
        if (response.status === 409) {
          window.dispatchEvent(new CustomEvent('mvr-availability-updated', {
            detail: { type: 'slot_conflict', date: formData.eventDate }
          }));
        }
        setBookingError(data?.error || 'Unable to complete booking. Please verify availability and your details.');
      }
    } catch {
      setBookingError('Could not connect to booking server. No booking was created — please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setFormData({
      serviceType: '',
      eventDate: getDefaultUpcomingISTDateString(3),
      preferredSlot: 'First Slot',
      eventFormat: 'In-Person Address',
      audienceSize: '100 - 500 Attendees',
      organizerName: '',
      email: '',
      phone: '',
      organization: '',
      city: '',
      themeNotes: ''
    });
    setPreviewModalOpen(false);
    setBookingSuccessData(null);
    setBookingError(null);
    setFormErrors({});
    setInlineAvailFeedback(null);
    setDownloadSuccess(false);
  };

  const handleDownloadPDF = () => {
    const formattedDate = new Date().toLocaleDateString('en-IN', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    try {
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pw = doc.internal.pageSize.getWidth();

      // Brand Colors
      const cNavy = [11, 21, 40];
      const cGold = [245, 184, 0];
      const cSlateDark = [15, 23, 42];
      const cSlateMuted = [100, 116, 139];
      const cBoxBg = [248, 250, 252];
      const cBoxBorder = [226, 232, 240];

      // 1. Header Navy Banner
      doc.setFillColor(...cNavy);
      doc.rect(0, 0, pw, 32, 'F');
      doc.setFillColor(...cGold);
      doc.rect(0, 32, pw, 2, 'F');

      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.text('MADURAI V RAMAKRISHNAN (MVR)', 14, 13);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...cGold);
      doc.text('MOTIVATIONAL SPEAKER', 14, 20);

      doc.setTextColor(203, 213, 225);
      doc.setFontSize(8);
      doc.text('Official Session Booking Confirmation & Receipt Voucher', 14, 26);

      // Confirmation status line
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...cSlateMuted);
      doc.text(`Status: ${bookingSuccessData?.status || 'Confirmed & Registered'}  •  Generated: ${formattedDate}`, 14, 41);

      // 2. Section 1: Client & Organization Details
      let curY = 48;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...cNavy);
      doc.text('1. CLIENT & ORGANIZATION DETAILS', 14, curY);

      curY += 3;
      doc.setFillColor(...cBoxBg);
      doc.setDrawColor(...cBoxBorder);
      doc.roundedRect(14, curY, pw - 28, 38, 2, 2, 'FD');

      const clientFields = [
        ['Organization Name:', formData.organization || 'N/A'],
        ['Primary Coordinator:', formData.organizerName || 'N/A'],
        ['Contact Phone:', formData.phone || 'N/A'],
        ['Confirmation Email:', formData.email || 'N/A'],
        ['Event City / Venue:', formData.city || 'N/A']
      ];

      let fieldY = curY + 7;
      doc.setFontSize(8.5);
      clientFields.forEach(([label, val]) => {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...cSlateMuted);
        doc.text(label, 20, fieldY);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(...cSlateDark);
        doc.text(String(val), 75, fieldY);
        fieldY += 6.5;
      });

      // 4. Section 2: Session Specifications
      curY += 45;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(...cNavy);
      doc.text('2. SPEAKING SESSION SPECIFICATIONS', 14, curY);

      curY += 3;
      doc.setFillColor(...cBoxBg);
      doc.setDrawColor(...cBoxBorder);
      doc.roundedRect(14, curY, pw - 28, 52, 2, 2, 'FD');

      const sessionFields = [
        ['Keynote Speaker:', 'Madurai V Ramakrishnan (MVR) • Motivational Speaker'],
        ['Event Name:', formData.serviceType || 'MVR Speaking Event'],
        ['Target Event Date:', formData.eventDate || 'N/A'],
        ['Preferred Slot:', formData.preferredSlot || 'N/A'],
        ['Format & Audience:', `${formData.eventFormat || 'In-Person'} • ${formData.audienceSize || '100 - 500 Attendees'}`],
        ['Theme / Notes:', formData.themeNotes || 'Standard Keynote / Program Itinerary']
      ];

      fieldY = curY + 7;
      sessionFields.forEach(([label, val]) => {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(...cSlateMuted);
        doc.text(label, 20, fieldY);
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(...cSlateDark);
        const textVal = String(val);
        const splitVal = doc.splitTextToSize(textVal, pw - 95);
        doc.text(splitVal[0] || '', 75, fieldY);
        fieldY += 6.5;
      });

      // 5. Section 3: Next Steps
      curY += 59;
      doc.setFillColor(241, 245, 249);
      doc.setDrawColor(203, 213, 225);
      doc.roundedRect(14, curY, pw - 28, 22, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...cNavy);
      doc.text('NEXT STEPS & COORDINATION TIMELINE:', 20, curY + 6);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...cSlateDark);
      const nextStepsText = `Our speaker coordination desk will review the session itinerary and reach out to ${formData.organizerName || 'your coordinator'} within 24 business hours with the speaker briefing, technical rider, and tailored engagement agreement.`;
      const splitNext = doc.splitTextToSize(nextStepsText, pw - 48);
      doc.text(splitNext, 20, curY + 12);

      // 6. Section 4: Support & Desk Contact
      curY += 28;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(...cSlateMuted);
      doc.text('COORDINATION DESK SUPPORT:', 14, curY);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...cSlateDark);
      doc.text('Hotline: +91 9751815145   |   Email: maduraivramakrishnan@gmail.com   |   Web: maduraivramakrishnan.com', 14, curY + 5);

      // 7. Bottom Footer Line
      doc.setDrawColor(...cGold);
      doc.line(14, 280, pw - 14, 280);

      doc.setFontSize(7.5);
      doc.setTextColor(...cSlateMuted);
      doc.text('Thank you for choosing Madurai V Ramakrishnan to inspire and transform your audience.', pw / 2, 285, { align: 'center' });
      doc.text('Official Booking Confirmation • InspireUp Executive Platform • Authenticated Record', pw / 2, 289, { align: 'center' });

      // Save as genuine PDF document
      doc.save(`MVR-Booking-Confirmation-${formData.eventDate || 'summary'}.pdf`);

      setDownloadSuccess(true);
      setTimeout(() => setDownloadSuccess(false), 3000);
    } catch (err) {
      console.error('PDF generation error, falling back to print:', err);
      window.print();
    }
  };

  return (
    <section id="booking" className="booking-section">
      <div className="container">
        <div className="section-header">
          <span className="section-tag">Booking</span>
          <h2 className="section-title">Book Your Session</h2>
        </div>

        <div className="booking-card-wrapper">
          {syncedFromCalendar && (
            <div className="calendar-synced-banner">
              <div className="synced-badge-left">
                <IconCheck size={18} className="synced-icon" />
                <span>
                  <strong>Calendar Slot Selected:</strong> {syncedFromCalendar.date} &bull; {syncedFromCalendar.slot}
                </span>
              </div>
              <button
                type="button"
                className="synced-dismiss-btn"
                onClick={() => setSyncedFromCalendar(null)}
                aria-label="Dismiss notice"
              >
                &times;
              </button>
            </div>
          )}

          <form className="booking-form" onSubmit={handleSubmit} noValidate>
            <div className="form-grid-layout">
              {/* Official Speaking Service Select */}
              <div className="form-group">
                <label htmlFor="serviceType" className="form-label">Speaking Service *</label>
                <select
                  id="serviceType"
                  name="serviceType"
                  value={formData.serviceType}
                  onChange={handleChange}
                  className={`form-control ${formErrors.serviceType ? 'input-error' : ''}`}
                  required
                >
                  <option value="">Select a speaking service...</option>
                  {OFFICIAL_SERVICES.map((svc) => (
                    <option key={svc} value={svc}>{svc}</option>
                  ))}
                </select>
                {formErrors.serviceType && (
                  <span className="field-error-msg">{formErrors.serviceType}</span>
                )}
              </div>

              {/* Target Date with Check Availability Action */}
              <div className="form-group form-group-target-date">
                <label htmlFor="eventDate" className="form-label">Target Event Date *</label>
                <div className="date-input-combo-wrapper">
                  <input
                    type="date"
                    id="eventDate"
                    name="eventDate"
                    value={formData.eventDate}
                    onChange={(e) => {
                      handleChange(e);
                      setInlineAvailFeedback(null);
                    }}
                    className={`form-control ${formErrors.eventDate ? 'input-error' : ''}`}
                    min={todayIST}
                  />
                  <button
                    type="button"
                    className="btn-combo-check-action"
                    onClick={handleCheckDateAvailability}
                    disabled={checkingAvail}
                    title="Check slot availability"
                  >
                    Check
                  </button>
                </div>
                {formErrors.eventDate && <span className="error-text">{formErrors.eventDate}</span>}
                {inlineAvailFeedback && (
                  <div className={`inline-avail-banner ${inlineAvailFeedback.type}`}>
                    {inlineAvailFeedback.type === 'error' ? (
                      <IconAlertCircle size={14} className="avail-feedback-icon" />
                    ) : (
                      <IconCheck size={14} className="avail-feedback-icon" />
                    )}
                    <span className="avail-feedback-text">{inlineAvailFeedback.message}</span>
                    <a href="#availability" className="avail-calendar-shortcut">
                      View in Calendar &uarr;
                    </a>
                  </div>
                )}
              </div>


              {/* Preferred Slot */}
              <div className="form-group">
                <label htmlFor="preferredSlot" className="form-label">Preferred Slot *</label>
                <select
                  id="preferredSlot"
                  name="preferredSlot"
                  value={formData.preferredSlot}
                  onChange={handleChange}
                  className="form-control"
                >
                  {slotOptions.map((slot) => (
                    <option key={slot} value={slot}>{slot}</option>
                  ))}
                  {formData.preferredSlot && !slotOptions.includes(formData.preferredSlot) && (
                    <option value={formData.preferredSlot}>{formData.preferredSlot}</option>
                  )}
                </select>
              </div>

              {/* Event Format */}
              <div className="form-group">
                <label htmlFor="eventFormat" className="form-label">Event Format *</label>
                <select
                  id="eventFormat"
                  name="eventFormat"
                  value={formData.eventFormat}
                  onChange={handleChange}
                  className="form-control"
                >
                  {formatOptions.map((fmt) => (
                    <option key={fmt} value={fmt}>{fmt}</option>
                  ))}
                </select>
              </div>

              {/* Audience Size */}
              <div className="form-group">
                <label htmlFor="audienceSize" className="form-label">Estimated Audience Size *</label>
                <select
                  id="audienceSize"
                  name="audienceSize"
                  value={formData.audienceSize}
                  onChange={handleChange}
                  className="form-control"
                >
                  {audienceOptions.map((size) => (
                    <option key={size} value={size}>{size}</option>
                  ))}
                </select>
              </div>

              {/* Event City */}
              <div className="form-group">
                <label htmlFor="city" className="form-label">City / Destination *</label>
                <input
                  type="text"
                  id="city"
                  name="city"
                  placeholder="e.g. Chennai, Tamil Nadu"
                  value={formData.city}
                  onChange={handleChange}
                  className={`form-control ${formErrors.city ? 'input-error' : ''}`}
                />
                {formErrors.city && <span className="error-text">{formErrors.city}</span>}
              </div>

              {/* Organizer Name */}
              <div className="form-group">
                <label htmlFor="organizerName" className="form-label">Full Name / Organizer Name *</label>
                <input
                  type="text"
                  id="organizerName"
                  name="organizerName"
                  placeholder="e.g. Anandha Kumar"
                  value={formData.organizerName}
                  onChange={handleChange}
                  className={`form-control ${formErrors.organizerName ? 'input-error' : ''}`}
                />
                {formErrors.organizerName && <span className="error-text">{formErrors.organizerName}</span>}
              </div>

              {/* Work Email */}
              <div className="form-group">
                <label htmlFor="email" className="form-label">Work Email Address *</label>
                <input
                  type="email"
                  id="email"
                  name="email"
                  placeholder="e.g. contact@company.com"
                  value={formData.email}
                  onChange={handleChange}
                  className={`form-control ${formErrors.email ? 'input-error' : ''}`}
                />
                {formErrors.email && <span className="error-text">{formErrors.email}</span>}
              </div>

              {/* Phone */}
              <div className="form-group">
                <label htmlFor="phone" className="form-label">Contact Phone / WhatsApp *</label>
                <input
                  type="tel"
                  id="phone"
                  name="phone"
                  placeholder="e.g. +91 98765 43210"
                  value={formData.phone}
                  onChange={handleChange}
                  className={`form-control ${formErrors.phone ? 'input-error' : ''}`}
                />
                {formErrors.phone && <span className="error-text">{formErrors.phone}</span>}
              </div>

              {/* Organization */}
              <div className="form-group">
                <label htmlFor="organization" className="form-label">Company / Institution Name *</label>
                <input
                  type="text"
                  id="organization"
                  name="organization"
                  placeholder="e.g. Apex Global Technologies"
                  value={formData.organization}
                  onChange={handleChange}
                  className={`form-control ${formErrors.organization ? 'input-error' : ''}`}
                />
                {formErrors.organization && <span className="error-text">{formErrors.organization}</span>}
              </div>
            </div>

            {/* Special Notes / Themes */}
            <div className="form-group full-width-group">
              <label htmlFor="themeNotes" className="form-label">Event Theme &amp; Special Goals (Optional)</label>
              <textarea
                id="themeNotes"
                name="themeNotes"
                rows="2"
                placeholder="Mention specific organizational challenges, speaking themes, or language preferences (Tamil / English)..."
                value={formData.themeNotes}
                onChange={handleChange}
                className="form-control"
              ></textarea>
            </div>

            {/* Submit Action */}
            <div className="form-action-row">
              <button type="submit" className="btn btn-primary btn-submit-booking">
                <span>Book Slot &amp; Review Summary &rarr;</span>
              </button>
            </div>
          </form>
        </div>

        {/* Safe Booking Review Summary Modal */}
        {previewModalOpen && (
          <div className="service-modal-backdrop" onClick={() => setPreviewModalOpen(false)}>
            <div
              className="service-modal-card booking-summary-modal"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="summary-modal-title"
            >
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setPreviewModalOpen(false)}
                aria-label="Close summary preview"
              >
                <IconClose size={22} />
              </button>

              {bookingSuccessData ? (
                /* Success View after Confirm & Book */
                <div className="booking-success-view">
                  <div className="booking-success-badge-wrap">
                    <div className="booking-success-icon-wrap">
                      <IconCheck size={32} />
                    </div>
                    <span className="modal-badge success-badge">Booking Confirmed</span>
                    <h3 id="summary-modal-title" className="modal-title">Session Request Confirmed!</h3>
                    <p className="modal-duration">Registered for: <strong>{formData.organization}</strong></p>
                  </div>

                  <div className="summary-table">
                    <div className="summary-row">
                      <span className="summary-key">Speaker / Event:</span>
                      <span className="summary-value">Madurai V Ramakrishnan &bull; {formData.serviceType}</span>
                    </div>
                    <div className="summary-row">
                      <span className="summary-key">Target Date &amp; Slot:</span>
                      <span className="summary-value">{formData.eventDate} ({formData.preferredSlot})</span>
                    </div>
                    <div className="summary-row">
                      <span className="summary-key">Format &amp; Audience:</span>
                      <span className="summary-value">{formData.eventFormat} &bull; {formData.audienceSize}</span>
                    </div>
                    <div className="summary-row">
                      <span className="summary-key">Coordinator Contact:</span>
                      <span className="summary-value">{formData.organizerName} ({formData.phone})</span>
                    </div>
                    <div className="summary-row">
                      <span className="summary-key">Applicable Price:</span>
                      <span className="summary-value">₹{bookingSuccessData.applicablePriceInr ?? 0} (Free confirmation request)</span>
                    </div>
                    <div className="summary-row">
                      <span className="summary-key">Confirmation Email:</span>
                      <span className="summary-value">
                        {bookingSuccessData.emailDelivery
                          ? bookingSuccessData.emailDelivery.sent
                            ? `Sent to ${bookingSuccessData.emailDelivery.recipient}`
                            : bookingSuccessData.emailDelivery.status === 'failed'
                              ? `Delivery failed (${bookingSuccessData.emailDelivery.error || 'SMTP error'}) — booking saved`
                              : bookingSuccessData.emailDelivery.message || formData.email
                          : bookingSuccessData.dbPersisted
                            ? formData.email
                            : `${formData.email} (Coordinator follow-up)`}
                      </span>
                    </div>
                    <div className="summary-row">
                      <span className="summary-key">Event City:</span>
                      <span className="summary-value">{formData.city}</span>
                    </div>
                  </div>

                  <div className="booking-next-steps">
                    <p className="next-steps-heading">Next Steps:</p>
                    <p className="next-steps-text">
                      Our speaker coordination desk will review the session itinerary and reach out to <strong>{formData.organizerName}</strong> within <strong>24 business hours</strong> with the speaker briefing and tailored agreement.
                    </p>
                  </div>

                  <div className="modal-footer success-modal-footer">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        setPreviewModalOpen(false);
                        handleReset();
                      }}
                    >
                      Done &amp; Close
                    </button>
                    <button
                      type="button"
                      className={`btn btn-secondary btn-download-summary ${downloadSuccess ? 'downloaded' : ''}`}
                      onClick={handleDownloadPDF}
                      title="Download Official Booking Confirmation as PDF Document"
                    >
                      {downloadSuccess ? (
                        <>
                          <IconCheck size={16} />
                          <span>PDF Downloaded!</span>
                        </>
                      ) : (
                        <>
                          <IconDownload size={16} />
                          <span>Download PDF</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => window.print()}
                      title="Print or Save as PDF"
                    >
                      Print Summary
                    </button>
                  </div>
                </div>
              ) : (
                /* Pre-booking Verification & Confirmation View */
                <>
                  <div className="modal-header">
                    <span className="modal-badge">Booking Form Verification</span>
                    <h3 id="summary-modal-title" className="modal-title">Inquiry Summary Preview</h3>
                    <p className="modal-duration">Validation successful for: <strong>{formData.organization}</strong></p>
                  </div>

                  <div className="modal-body">
                    {bookingError && (
                      <div className="booking-error-alert" role="alert">
                        <IconAlertCircle size={16} />
                        <span>{bookingError}</span>
                      </div>
                    )}

                    <div className="summary-table">
                      <div className="summary-row">
                        <span className="summary-key">Speaking Service:</span>
                        <span className="summary-value">{formData.serviceType}</span>
                      </div>
                      <div className="summary-row">
                        <span className="summary-key">Applicable Price:</span>
                        <span className="summary-value">₹0 (Free confirmation request)</span>
                      </div>
                      <div className="summary-row">
                        <span className="summary-key">Target Date &amp; Slot:</span>
                        <span className="summary-value">{formData.eventDate} ({formData.preferredSlot})</span>
                      </div>
                      <div className="summary-row">
                        <span className="summary-key">Format &amp; Audience:</span>
                        <span className="summary-value">{formData.eventFormat} &bull; {formData.audienceSize}</span>
                      </div>
                      <div className="summary-row">
                        <span className="summary-key">Organizer Contact:</span>
                        <span className="summary-value">{formData.organizerName} ({formData.phone})</span>
                      </div>
                      <div className="summary-row">
                        <span className="summary-key">Email:</span>
                        <span className="summary-value">{formData.email}</span>
                      </div>
                      <div className="summary-row">
                        <span className="summary-key">Location:</span>
                        <span className="summary-value">{formData.city}</span>
                      </div>
                      {formData.themeNotes && (
                        <div className="summary-row">
                          <span className="summary-key">Theme / Notes:</span>
                          <span className="summary-value">{formData.themeNotes}</span>
                        </div>
                      )}
                    </div>

                    <div className="safety-protocol-banner">
                      <span className="protocol-title">Booking Verification:</span>
                      <p>
                        All form details have been validated. Click <strong>Book This Slot Now</strong> below to register your session with MVR Executive Coordination Desk.
                      </p>
                    </div>
                  </div>

                  <div className="modal-footer">
                    {/* The requested Book Option */}
                    <button
                      type="button"
                      className="btn btn-primary btn-confirm-book"
                      onClick={handleConfirmBooking}
                      disabled={isSubmitting}
                      title="Confirm this speaking slot and complete your booking"
                    >
                      <IconCheck size={18} />
                      <span>{isSubmitting ? 'Registering Booking...' : 'Book This Slot Now'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-navy"
                      onClick={() => setPreviewModalOpen(false)}
                      disabled={isSubmitting}
                    >
                      Edit Information
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={handleReset}
                      disabled={isSubmitting}
                    >
                      Clear Form
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
