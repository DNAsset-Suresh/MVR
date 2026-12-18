import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { IconCalendar, IconCheck, IconAlertCircle, IconClock } from './Icons';

const API_BASE_URL = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL)
  ? import.meta.env.VITE_API_URL
  : 'http://localhost:5005';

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

function buildNavigableMonths(todayIso) {
  const [startYear, startMonth] = todayIso.split('-').map((n) => parseInt(n, 10));
  const list = [];
  for (let offset = 0; offset <= 120; offset += 1) {
    const dt = new Date(Date.UTC(startYear, startMonth - 1 + offset, 1));
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth() + 1;
    const key = `${y}-${String(m).padStart(2, '0')}`;
    const label = dt.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const firstWeekday = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
    list.push({ key, label, year: y, month: m, daysInMonth, firstWeekday });
  }
  return list;
}

export const AdminAvailabilityPanel = ({ adminToken, onAuthExpired }) => {
  const [todayIso] = useState(() => getTodayISTDateString());
  const monthsList = useMemo(() => buildNavigableMonths(todayIso), [todayIso]);
  const [monthIdx, setMonthIdx] = useState(0);
  const activeMonth = monthsList[monthIdx] || monthsList[0];

  const [daysMap, setDaysMap] = useState({});
  const [bookingsInRange, setBookingsInRange] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);

  // Selection & edit form
  const [startDate, setStartDate] = useState(todayIso);
  const [endDate, setEndDate] = useState(todayIso);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [actionResult, setActionResult] = useState(null);
  const [actionError, setActionError] = useState(null);

  const fetchAdminAvailability = useCallback(async (monthKey, { silent = false } = {}) => {
    await Promise.resolve();
    if (!adminToken) {
      setLoadError('Server-verified administrator token is missing. Please sign in again.');
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    setLoadError(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/availability?month=${encodeURIComponent(monthKey)}`, {
        headers: {
          Authorization: `Bearer ${adminToken}`
        },
        cache: 'no-store'
      });
      const data = await res.json().catch(() => null);

      if (res.status === 401 || res.status === 403) {
        setLoadError(data?.error || 'Administrator session invalid or expired.');
        if (onAuthExpired) onAuthExpired(data?.error);
        return;
      }

      if (!res.ok || !data?.success) {
        setLoadError(data?.error || 'Failed to load live admin availability data.');
        return;
      }

      if (!data.dbConnected || !data.availabilityVerified) {
        setLoadError(data.message || 'PostgreSQL availability database is not connected.');
        return;
      }

      setDaysMap(data.days || {});
      setBookingsInRange(data.bookingsInRange || []);
      setAuditLogs(data.auditLogs || []);
    } catch {
      setLoadError('Network error reaching admin availability API.');
    } finally {
      setLoading(false);
    }
  }, [adminToken, onAuthExpired]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cancelled) {
        await fetchAdminAvailability(activeMonth.key);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeMonth.key, fetchAdminAvailability]);

  // Real-time synchronization from bookings or other admin tabs
  useEffect(() => {
    const refresh = () => fetchAdminAvailability(activeMonth.key, { silent: true });
    window.addEventListener('mvr-availability-updated', refresh);
    let evtSource = null;
    try {
      if (typeof window !== 'undefined' && typeof window.EventSource === 'function') {
        evtSource = new window.EventSource(`${API_BASE_URL}/api/availability/stream`);
        evtSource.addEventListener('availability-updated', refresh);
      }
    } catch {
      // Ignore if SSE unsupported
    }
    return () => {
      window.removeEventListener('mvr-availability-updated', refresh);
      if (evtSource) evtSource.close();
    };
  }, [activeMonth.key, fetchAdminAvailability]);

  const handleUpdateAvailability = async (targetStatus) => {
    setActionError(null);
    setActionResult(null);

    if (!startDate) {
      setActionError('Select a start date first.');
      return;
    }

    const effectiveEnd = endDate && endDate >= startDate ? endDate : startDate;
    setSubmitting(true);

    try {
      const res = await fetch(`${API_BASE_URL}/api/admin/availability`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`
        },
        body: JSON.stringify({
          startDate,
          endDate: effectiveEnd,
          status: targetStatus,
          reason: reason.trim()
        })
      });
      const data = await res.json().catch(() => null);

      if (res.status === 401 || res.status === 403) {
        setActionError(data?.error || 'Administrator authorization failed. Please re-authenticate.');
        if (onAuthExpired) onAuthExpired(data?.error);
        return;
      }

      if (!res.ok || !data?.success) {
        setActionError(data?.error || 'Failed to update availability status.');
        return;
      }

      setActionResult(data);
      window.dispatchEvent(new CustomEvent('mvr-availability-updated', {
        detail: {
          type: 'admin_availability_updated',
          status: targetStatus,
          startDate,
          endDate: effectiveEnd,
          version: data.availabilityVersion
        }
      }));
      await fetchAdminAvailability(activeMonth.key, { silent: true });
    } catch {
      setActionError('Network error while saving availability change.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDayClick = (iso) => {
    if (iso < todayIso) return;
    setActionError(null);
    if (!startDate || (startDate && endDate && endDate !== startDate) || iso < startDate) {
      setStartDate(iso);
      setEndDate(iso);
    } else if (iso === startDate) {
      setStartDate(iso);
      setEndDate(iso);
    } else {
      setEndDate(iso);
    }
  };

  const blankCells = Array.from({ length: activeMonth.firstWeekday });
  const daysInMonth = Array.from({ length: activeMonth.daysInMonth }, (_, i) => i + 1);
  const selectedDaySummary = daysMap[startDate] || null;
  const bookingsOnSelectedRange = useMemo(() => {
    const effectiveEnd = endDate && endDate >= startDate ? endDate : startDate;
    return bookingsInRange.filter((b) => b.event_date >= startDate && b.event_date <= effectiveEnd);
  }, [bookingsInRange, startDate, endDate]);

  return (
    <div className="admin-availability-panel">
      <div className="admin-avail-header">
        <div>
          <span className="admin-avail-title">
            <IconCalendar size={16} />
            <span>Authorized Availability Overrides</span>
          </span>
          <p className="admin-avail-subtitle">
            Click a date or pick a range to mark Available or Unavailable. Fully booked dates and existing bookings are never cancelled automatically.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-refresh-orders"
          onClick={() => fetchAdminAvailability(activeMonth.key)}
          disabled={loading}
        >
          <span>&#8635; {loading ? 'Syncing...' : 'Refresh'}</span>
        </button>
      </div>

      {loadError && (
        <div className="login-error-alert" role="alert">
          <IconAlertCircle size={16} />
          <span>{loadError}</span>
        </div>
      )}

      {/* Mini Admin Calendar Grid */}
      <div className="admin-cal-card">
        <div className="admin-cal-nav">
          <button
            type="button"
            className="cal-nav-arrow-btn"
            onClick={() => monthIdx > 0 && setMonthIdx(monthIdx - 1)}
            disabled={monthIdx === 0}
            aria-label="Previous Month"
          >
            &lsaquo;
          </button>
          <strong>{activeMonth.label}</strong>
          <button
            type="button"
            className="cal-nav-arrow-btn"
            onClick={() => monthIdx < monthsList.length - 1 && setMonthIdx(monthIdx + 1)}
            disabled={monthIdx === monthsList.length - 1}
            aria-label="Next Month"
          >
            &rsaquo;
          </button>
        </div>

        <div className="admin-cal-weekdays">
          <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>
        </div>

        <div className="admin-cal-grid">
          {blankCells.map((_, i) => (
            <div key={`ab-${i}`} className="admin-cal-cell empty" aria-hidden="true" />
          ))}
          {daysInMonth.map((day) => {
            const iso = `${activeMonth.key}-${String(day).padStart(2, '0')}`;
            const isPast = iso < todayIso;
            const summary = daysMap[iso];
            const color = isPast ? 'past' : (summary?.calendarColor || 'unverified');
            const effectiveEnd = endDate && endDate >= startDate ? endDate : startDate;
            const inRange = !isPast && startDate && iso >= startDate && iso <= effectiveEnd;
            const dayBookingsCount = summary?.bookedCount || 0;

            return (
              <button
                key={iso}
                type="button"
                disabled={isPast}
                onClick={() => handleDayClick(iso)}
                className={`admin-cal-cell color-${color} ${inRange ? 'range-selected' : ''}`}
                title={`${iso}: ${summary?.colorLabel || (isPast ? 'Past' : 'Unverified')} ${dayBookingsCount > 0 ? `(${dayBookingsCount} booked)` : ''}`}
              >
                <span className="admin-cal-day">{day}</span>
                {dayBookingsCount > 0 && (
                  <span className="admin-cal-booked-tag">{dayBookingsCount}B</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="admin-cal-legend">
          <span><i className="legend-dot dot-green" /> Available</span>
          <span><i className="legend-dot dot-yellow" /> Unavailable</span>
          <span><i className="legend-dot dot-red" /> Fully Booked</span>
        </div>
      </div>

      {/* Date Range Controls */}
      <div className="admin-controls-form-box">
        <div className="admin-range-inputs-row">
          <div className="admin-input-col">
            <label htmlFor="admin-avail-start">Start Date</label>
            <input
              id="admin-avail-start"
              type="date"
              className="form-control"
              min={todayIso}
              value={startDate}
              onChange={(e) => {
                const v = e.target.value;
                setStartDate(v);
                if (!endDate || endDate < v) setEndDate(v);
              }}
            />
          </div>
          <div className="admin-input-col">
            <label htmlFor="admin-avail-end">End Date (Range)</label>
            <input
              id="admin-avail-end"
              type="date"
              className="form-control"
              min={startDate || todayIso}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
        </div>

        <div className="admin-input-col">
          <label htmlFor="admin-avail-reason">Reason / Scheduling Note (Optional)</label>
          <input
            id="admin-avail-reason"
            type="text"
            className="form-control"
            maxLength={300}
            placeholder="e.g., International conference travel, Public holiday, Extra keynote dates opened"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>

        {selectedDaySummary && (
          <div className="admin-selection-status-note">
            <strong>{startDate}:</strong> {selectedDaySummary.colorLabel} &mdash; {selectedDaySummary.statusReason}
            {selectedDaySummary.manualBlock?.changedBy && (
              <span> (Last updated by {selectedDaySummary.manualBlock.changedBy})</span>
            )}
          </div>
        )}

        {bookingsOnSelectedRange.length > 0 && (
          <div className="admin-affected-bookings-warning">
            <strong>
              <IconAlertCircle size={14} /> Existing Bookings Preserved in Selected Range ({bookingsOnSelectedRange.length}):
            </strong>
            <ul>
              {bookingsOnSelectedRange.slice(0, 5).map((bk) => (
                <li key={bk.reference_code}>
                  <code>{bk.reference_code}</code> &bull; {bk.event_date} ({bk.preferred_slot}) &bull; {bk.organizer_name} ({bk.organization})
                </li>
              ))}
            </ul>
          </div>
        )}

        {actionError && (
          <div className="login-error-alert" role="alert">
            <IconAlertCircle size={16} />
            <span>{actionError}</span>
          </div>
        )}

        {actionResult && (
          <div className="admin-action-success-banner" role="status">
            <IconCheck size={16} />
            <div>
              <strong>
                Updated {actionResult.startDate}
                {actionResult.endDate !== actionResult.startDate ? ` to ${actionResult.endDate}` : ''} &rarr;{' '}
                {actionResult.status === 'available' ? 'Available' : 'Unavailable'}
              </strong>
              <div className="admin-audit-meta">
                By {actionResult.changedBy} at {new Date(actionResult.changedAt).toLocaleString()}
                {actionResult.affectedBookings?.length > 0 && (
                  <span> &bull; {actionResult.affectedBookings.length} existing booking(s) preserved untouched</span>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="admin-action-buttons-row">
          <button
            type="button"
            className="btn btn-mark-available"
            disabled={submitting || !adminToken}
            onClick={() => handleUpdateAvailability('available')}
          >
            <IconCheck size={15} />
            <span>{submitting ? 'Saving...' : 'Mark Available'}</span>
          </button>
          <button
            type="button"
            className="btn btn-mark-unavailable"
            disabled={submitting || !adminToken}
            onClick={() => handleUpdateAvailability('unavailable')}
          >
            <IconAlertCircle size={15} />
            <span>{submitting ? 'Saving...' : 'Mark Unavailable'}</span>
          </button>
        </div>
      </div>

      {/* Audit Log */}
      {auditLogs.length > 0 && (
        <div className="admin-audit-log-box">
          <h5>
            <IconClock size={14} /> Recent Availability Audit Log
          </h5>
          <div className="admin-audit-list">
            {auditLogs.slice(0, 8).map((log) => (
              <div key={log.id} className="admin-audit-row">
                <span className={`audit-pill ${log.action_type === 'available' ? 'pill-green' : 'pill-yellow'}`}>
                  {log.action_type}
                </span>
                <span className="audit-dates">
                  {log.start_date}
                  {log.end_date && log.end_date !== log.start_date ? ` → ${log.end_date}` : ''}
                </span>
                <span className="audit-who">{log.changed_by}</span>
                {log.reason && <span className="audit-reason">“{log.reason}”</span>}
                {log.affected_bookings_count > 0 && (
                  <span className="audit-affected">{log.affected_bookings_count} booking(s) preserved</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
