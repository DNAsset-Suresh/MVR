import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { IconCheck, IconSearch, IconAlertCircle } from './Icons';

const API_BASE = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL)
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

const ALL_MONTH_NAMES = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' }
];

const YEAR_OPTIONS = Array.from({ length: 11 }, (_, i) => 2026 + i); // 2026 through 2036

function buildNavigableMonths(todayIso) {
  const [startYear, startMonth] = todayIso.split('-').map((n) => parseInt(n, 10));
  const list = [];
  // 120 months = 10 full years of calendar navigation
  for (let offset = 0; offset <= 120; offset += 1) {
    const dt = new Date(Date.UTC(startYear, startMonth - 1 + offset, 1));
    const y = dt.getUTCFullYear();
    const m = dt.getUTCMonth() + 1;
    const key = `${y}-${String(m).padStart(2, '0')}`;
    const label = dt.toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC'
    });
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const firstWeekday = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
    list.push({ key, label, year: y, month: m, daysInMonth, firstWeekday });
  }
  return list;
}

function getReadableSlotTitle(slot, idx) {
  let title = slot?.label || (idx === 0 ? 'First Slot' : 'Second Slot');
  // Strip parenthesized time (e.g., "(05:30 PM – 08:30 PM)") or trailing hyphenated time
  title = title.replace(/\s*\([^)]*\)/g, '').replace(/\s*[-–—]\s*\d{1,2}:\d{2}.*$/i, '').trim();
  if (/^\d{1,2}:\d{2}/.test(title)) {
    return (title.includes('05:30') || title.includes('5:30')) ? 'Second Slot' : 'First Slot';
  }
  return title || (idx === 0 ? 'First Slot' : 'Second Slot');
}

function getSlotSelectionValue(slot) {
  const raw = `${slot?.label || ''} ${slot?.slot_time || ''}`.toLowerCase();
  if (raw.includes('first slot') || raw.includes('10:00')) return 'First Slot';
  if (raw.includes('second slot') || raw.includes('05:30') || raw.includes('5:30')) return 'Second Slot';
  return slot?.label || slot?.slot_time || 'First Slot';
}

export const AvailabilitySection = () => {
  const [todayIso] = useState(() => getTodayISTDateString());
  const monthsList = useMemo(() => buildNavigableMonths(todayIso), [todayIso]);

  const [monthIdx, setMonthIdx] = useState(0);
  const currentMonthMeta = monthsList[monthIdx] || monthsList[0];

  const [selectedDateIso, setSelectedDateIso] = useState(todayIso);
  const [selectedSlotTime, setSelectedSlotTime] = useState(null);
  const [slotConfirmedMsg, setSlotConfirmedMsg] = useState(null);

  // Live backend calendar data for active month
  const [monthDaysMap, setMonthDaysMap] = useState({});
  const [loadedMonthKey, setLoadedMonthKey] = useState(null);
  const [isRefreshingCalendar, setIsRefreshingCalendar] = useState(false);
  const [calendarError, setCalendarError] = useState(null);
  const [availabilityVersion, setAvailabilityVersion] = useState(1);

  const isLoadingCalendar = isRefreshingCalendar || loadedMonthKey !== currentMonthMeta.key;

  // Quick Date Checker
  const [checkDateInput, setCheckDateInput] = useState(todayIso);
  const [isCheckingAvail, setIsCheckingAvail] = useState(false);
  const [checkStatusBanner, setCheckStatusBanner] = useState(null);

  const loadMonthAvailability = useCallback(async (monthKey, { silent = false } = {}) => {
    if (!monthKey) return;
    if (!silent) {
      await Promise.resolve();
      setIsRefreshingCalendar(true);
    }
    setCalendarError(null);

    try {
      const res = await fetch(`${API_BASE}/api/availability?month=${encodeURIComponent(monthKey)}`, {
        cache: 'no-store'
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data || !data.success || data.lookupFailed) {
        setMonthDaysMap({});
        setCalendarError({
          type: 'error',
          message: data?.error || 'Live availability check failed. Dates are temporarily unverified — please retry.'
        });
        return;
      }

      if (!data.dbConnected || !data.availabilityVerified) {
        setMonthDaysMap({});
        setCalendarError({
          type: 'unconfigured',
          message: data.message || 'Live availability database is not verified yet.'
        });
        return;
      }

      setMonthDaysMap(data.days || {});
      if (data.availabilityVersion) {
        setAvailabilityVersion(data.availabilityVersion);
      }
      setCalendarError(null);
    } catch {
      setMonthDaysMap({});
      setCalendarError({
        type: 'error',
        message: 'Could not reach the availability server. Live statuses are hidden rather than marked unavailable.'
      });
    } finally {
      setLoadedMonthKey(monthKey);
      setIsRefreshingCalendar(false);
    }
  }, []);

  // Fetch active month whenever month changes
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!cancelled) {
        await loadMonthAvailability(currentMonthMeta.key, { silent: true });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentMonthMeta.key, loadMonthAvailability]);

  // Real-time synchronization via SSE stream + window custom event
  useEffect(() => {
    const refreshCurrentMonth = () => {
      loadMonthAvailability(currentMonthMeta.key, { silent: true });
    };

    window.addEventListener('mvr-availability-updated', refreshCurrentMonth);

    let evtSource = null;
    try {
      if (typeof window !== 'undefined' && typeof window.EventSource === 'function') {
        evtSource = new window.EventSource(`${API_BASE}/api/availability/stream`);
        evtSource.addEventListener('availability-updated', () => {
          refreshCurrentMonth();
        });
      }
    } catch {
      // Fall back cleanly if SSE cannot connect in this environment
    }

    return () => {
      window.removeEventListener('mvr-availability-updated', refreshCurrentMonth);
      if (evtSource) {
        evtSource.close();
      }
    };
  }, [currentMonthMeta.key, loadMonthAvailability]);

  // Ensure selectedDateIso derives active bookability cleanly without extra render effects
  const selectedDaySummary = monthDaysMap[selectedDateIso] || null;
  const effectiveSelectedSlotTime = selectedDaySummary?.bookable ? selectedSlotTime : null;
  const effectiveSlotConfirmedMsg = selectedDaySummary?.bookable ? slotConfirmedMsg : null;

  const handlePrevMonth = () => {
    if (monthIdx > 0) {
      const nextMeta = monthsList[monthIdx - 1];
      setMonthIdx(monthIdx - 1);
      const nextIso = nextMeta.key === todayIso.slice(0, 7) ? todayIso : `${nextMeta.key}-01`;
      setSelectedDateIso(nextIso);
      setCheckDateInput(nextIso);
      setSelectedSlotTime(null);
      setSlotConfirmedMsg(null);
    }
  };

  const handleNextMonth = () => {
    if (monthIdx < monthsList.length - 1) {
      const nextMeta = monthsList[monthIdx + 1];
      setMonthIdx(monthIdx + 1);
      const nextIso = `${nextMeta.key}-01`;
      setSelectedDateIso(nextIso);
      setCheckDateInput(nextIso);
      setSelectedSlotTime(null);
      setSlotConfirmedMsg(null);
    }
  };

  const handleMonthSelect = (newMonth) => {
    const targetKey = `${currentMonthMeta.year}-${String(newMonth).padStart(2, '0')}`;
    const targetIdx = monthsList.findIndex((m) => m.key === targetKey);
    if (targetIdx >= 0) {
      setMonthIdx(targetIdx);
      const nextIso = targetKey === todayIso.slice(0, 7) ? todayIso : `${targetKey}-01`;
      setSelectedDateIso(nextIso);
      setCheckDateInput(nextIso);
      setSelectedSlotTime(null);
      setSlotConfirmedMsg(null);
    }
  };

  const handleYearSelect = (newYear) => {
    const targetKey = `${newYear}-${String(currentMonthMeta.month).padStart(2, '0')}`;
    let targetIdx = monthsList.findIndex((m) => m.key === targetKey);
    if (targetIdx < 0 && targetKey < todayIso.slice(0, 7)) {
      targetIdx = 0;
    }
    if (targetIdx >= 0) {
      setMonthIdx(targetIdx);
      const nextIso = targetKey === todayIso.slice(0, 7) ? todayIso : `${targetKey}-01`;
      setSelectedDateIso(nextIso);
      setCheckDateInput(nextIso);
      setSelectedSlotTime(null);
      setSlotConfirmedMsg(null);
    }
  };

  // Allow booking ONLY for genuine available slots
  const handleSelectSlot = (slot) => {
    if (!selectedDaySummary?.bookable) return;
    if (String(slot?.status || '').toLowerCase() !== 'available') return;

    const chosenSlotValue = getSlotSelectionValue(slot);
    setSelectedSlotTime(slot.slot_time || chosenSlotValue);
    setSlotConfirmedMsg(`Locked in: ${getReadableSlotTitle(slot)} on ${selectedDateIso}.`);

    window.dispatchEvent(new CustomEvent('selectBookingSlot', {
      detail: {
        date: selectedDateIso,
        slot: chosenSlotValue,
        slotTime: slot.slot_time,
        label: slot.label || chosenSlotValue,
        availabilityVersion
      }
    }));

    const bookingEl = document.getElementById('booking');
    if (bookingEl) {
      bookingEl.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // Quick Date Availability Checker (strictly live backend, no fake fallback)
  const handleCheckAvailability = async (targetDateStr) => {
    const dateToVerify = (targetDateStr || checkDateInput || '').trim();

    if (!dateToVerify || !/^\d{4}-\d{2}-\d{2}$/.test(dateToVerify)) {
      setCheckStatusBanner({
        type: 'error',
        message: 'Please choose a valid target date to check.'
      });
      return;
    }

    if (dateToVerify < todayIso) {
      setCheckStatusBanner({
        type: 'error',
        message: `Date ${dateToVerify} is in the past. Only dates on or after ${todayIso} can be booked.`
      });
      return;
    }

    setIsCheckingAvail(true);
    setCheckStatusBanner(null);

    const targetMonthKey = dateToVerify.slice(0, 7);
    const matchingMonthIndex = monthsList.findIndex((m) => m.key === targetMonthKey);
    if (matchingMonthIndex >= 0) {
      setMonthIdx(matchingMonthIndex);
    }
    setSelectedDateIso(dateToVerify);
    setSelectedSlotTime(null);
    setSlotConfirmedMsg(null);

    try {
      const res = await fetch(`${API_BASE}/api/availability?date=${encodeURIComponent(dateToVerify)}`, {
        cache: 'no-store'
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data || !data.success || data.lookupFailed) {
        setCheckStatusBanner({
          type: 'error',
          message: data?.error || 'Availability check failed. Unable to determine status for this date.'
        });
        return;
      }

      if (!data.dbConnected || !data.availabilityVerified) {
        setCheckStatusBanner({
          type: 'error',
          message: data.message || 'Live database is not connected; availability cannot be verified.'
        });
        return;
      }

      const daySum = data.daySummary;
      if (daySum?.calendarColor === 'green') {
        const count = daySum.availableSlots?.length || 0;
        setCheckStatusBanner({
          type: 'success',
          message: `Available: ${count} slot${count === 1 ? '' : 's'} open on ${dateToVerify}.`
        });
      } else if (daySum?.calendarColor === 'red') {
        setCheckStatusBanner({
          type: 'booked',
          message: `Fully Booked: All slots on ${dateToVerify} are already reserved.`
        });
      } else {
        setCheckStatusBanner({
          type: 'unavailable',
          message: `Unavailable: ${daySum?.statusReason || `${dateToVerify} is closed or blocked.`}`
        });
      }
    } catch {
      setCheckStatusBanner({
        type: 'error',
        message: 'Network error while verifying live date availability. Please try again.'
      });
    } finally {
      setIsCheckingAvail(false);
    }
  };

  const blankCells = Array.from({ length: currentMonthMeta.firstWeekday });
  const daysInMonth = Array.from({ length: currentMonthMeta.daysInMonth }, (_, i) => i + 1);

  const selectedDayDisplayTitle = useMemo(() => {
    if (!selectedDateIso || !/^\d{4}-\d{2}-\d{2}$/.test(selectedDateIso)) return '';
    const [y, m, d] = selectedDateIso.split('-').map((n) => parseInt(n, 10));
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC'
    });
  }, [selectedDateIso]);

  return (
    <section id="availability" className="availability-section mvr-sage-theme">
      <div className="container">
        {/* Section Header */}
        <div className="section-header cal-sage-header">
          <span className="section-tag section-tag-sage">Calendar</span>
          <h2 className="section-title title-sage-contrast">Check Availability</h2>

        </div>

        {/* Quick Date Checker Bar */}
        <div className="cal-quick-checker-bar">
          <form
            className="quick-checker-form"
            onSubmit={(e) => {
              e.preventDefault();
              handleCheckAvailability();
            }}
          >
            <div className="quick-checker-input-wrapper">
              <label htmlFor="quickDateSearch" className="quick-checker-label">
                <span>Check Target Date:</span>
              </label>
              <input
                type="date"
                id="quickDateSearch"
                className="quick-checker-input"
                min={todayIso}
                value={checkDateInput}
                onChange={(e) => {
                  setCheckDateInput(e.target.value);
                  setCheckStatusBanner(null);
                }}
              />
            </div>
            <button
              type="submit"
              className="btn btn-quick-check-submit"
              disabled={isCheckingAvail}
            >
              <IconSearch size={15} />
              <span>{isCheckingAvail ? 'Checking...' : 'Check Availability'}</span>
            </button>
          </form>

          {checkStatusBanner && (
            <div className={`cal-check-toast ${checkStatusBanner.type}`} role="status">
              {checkStatusBanner.type === 'success' ? <IconCheck size={16} /> : <IconAlertCircle size={16} />}
              <span>{checkStatusBanner.message}</span>
            </div>
          )}
        </div>

        {/* Two-Card Live Calendar Stage */}
        <div className="mvr-calendar-stage-grid">
          {/* 1. Left Card: Calendar Month Grid */}
          <div className="cal-month-card">
            <div className="cal-card-header">
              <button
                type="button"
                className="cal-nav-arrow-btn"
                onClick={handlePrevMonth}
                disabled={monthIdx === 0}
                aria-label="Previous Month"
              >
                &lsaquo;
              </button>

              <div className="cal-header-title-wrap">
                <div className="cal-header-selects-row">
                  <select
                    className="cal-header-select cal-select-month"
                    value={currentMonthMeta.month}
                    onChange={(e) => handleMonthSelect(parseInt(e.target.value, 10))}
                    aria-label="Select Calendar Month"
                  >
                    {ALL_MONTH_NAMES.map((m) => (
                      <option
                        key={m.value}
                        value={m.value}
                        disabled={`${currentMonthMeta.year}-${String(m.value).padStart(2, '0')}` < todayIso.slice(0, 7)}
                      >
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <select
                    className="cal-header-select cal-select-year"
                    value={currentMonthMeta.year}
                    onChange={(e) => handleYearSelect(parseInt(e.target.value, 10))}
                    aria-label="Select Calendar Year"
                  >
                    {YEAR_OPTIONS.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
                {isLoadingCalendar && (
                  <span className="cal-live-sync-pill" role="status">Loading live status...</span>
                )}
              </div>

              <button
                type="button"
                className="cal-nav-arrow-btn"
                onClick={handleNextMonth}
                disabled={monthIdx === monthsList.length - 1}
                aria-label="Next Month"
              >
                &rsaquo;
              </button>
            </div>

            <div className="cal-weekdays-row">
              <span>Mon</span>
              <span>Tue</span>
              <span>Wed</span>
              <span>Thu</span>
              <span>Fri</span>
              <span>Sat</span>
              <span>Sun</span>
            </div>

            <div className="cal-days-grid">
              {blankCells.map((_, i) => (
                <div key={`blank-${i}`} className="cal-day-cell cal-day-empty" aria-hidden="true" />
              ))}

              {daysInMonth.map((day) => {
                const dayIso = `${currentMonthMeta.key}-${String(day).padStart(2, '0')}`;
                const isPast = dayIso < todayIso;
                const isToday = dayIso === todayIso;
                const isSelected = selectedDateIso === dayIso;
                const daySummary = !calendarError && !isLoadingCalendar ? monthDaysMap[dayIso] : null;

                let colorClass = 'day-status-unverified';
                let accessibleState = isPast ? 'Past' : isLoadingCalendar ? 'Loading' : 'Status unavailable';
                let shortTextTag = '';

                if (isPast) {
                  colorClass = 'day-past';
                  accessibleState = 'Past date';
                } else if (daySummary) {
                  if (daySummary.calendarColor === 'green') {
                    colorClass = 'day-status-green';
                    const openCount = daySummary.availableSlots?.length || 0;
                    accessibleState = `Available (${openCount} open slot${openCount === 1 ? '' : 's'})`;
                    shortTextTag = `${openCount} open`;
                  } else if (daySummary.calendarColor === 'red') {
                    colorClass = 'day-status-red';
                    accessibleState = 'Booked (Fully booked)';
                    shortTextTag = 'Booked';
                  } else {
                    colorClass = 'day-status-yellow';
                    accessibleState = `Unavailable (${daySummary.statusReason || 'Closed or blocked'})`;
                    shortTextTag = 'Closed';
                  }
                }

                return (
                  <button
                    key={dayIso}
                    type="button"
                    disabled={isPast}
                    className={`cal-day-cell ${colorClass} ${isToday ? 'day-today' : ''} ${isSelected && !isToday ? 'day-selected' : ''}`}
                    onClick={() => {
                      if (isPast) return;
                      setSelectedDateIso(dayIso);
                      setSelectedSlotTime(null);
                      setSlotConfirmedMsg(null);
                      setCheckDateInput(dayIso);
                    }}
                    title={`${dayIso} — ${accessibleState}`}
                    aria-label={`${dayIso} — ${accessibleState}${isToday ? ' (Today)' : ''}`}
                    aria-pressed={isSelected}
                  >
                    {isToday && <span className="cal-today-tag">TODAY</span>}
                    <span className="cal-day-number">{day}</span>
                    {!isPast && daySummary && (
                      <span className={`cal-status-chip chip-${daySummary.calendarColor}`}>
                        <span className={`cal-day-dot dot-${daySummary.calendarColor}`} aria-hidden="true" />
                        <span className="cal-chip-text">{shortTextTag}</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Required Accessible Color Legend */}
            <div className="cal-legend-bar" aria-label="Calendar Status Legend">
              <div className="legend-item">
                <span className="legend-dot dot-green" aria-hidden="true"></span>
                <span className="legend-text">Available</span>
              </div>
              <div className="legend-item">
                <span className="legend-dot dot-yellow" aria-hidden="true"></span>
                <span className="legend-text">Unavailable</span>
              </div>
              <div className="legend-item">
                <span className="legend-dot dot-red" aria-hidden="true"></span>
                <span className="legend-text">Booked</span>
              </div>
              <div className="legend-item">
                <span className="legend-dot dot-passed" aria-hidden="true"></span>
                <span className="legend-text">Past</span>
              </div>
            </div>
          </div>

          {/* 2. Right Card: Loading / Error / Green / Yellow / Red Details */}
          <div className="cal-details-card">
            {isLoadingCalendar ? (
              <div className="cal-status-state-box cal-loading-state" role="status" aria-live="polite">
                <h3 className="cal-no-dates-heading">Checking live availability...</h3>
                <p className="cal-no-dates-desc">
                  Fetching verified slot records for {currentMonthMeta.label} from the booking schedule.
                </p>
              </div>
            ) : calendarError ? (
              <div className="cal-status-state-box cal-error-state" role="alert">
                <IconAlertCircle size={32} className="cal-state-error-icon" />
                <h3 className="cal-no-dates-heading">Live Availability Check Failed</h3>
                <p className="cal-no-dates-desc">{calendarError.message}</p>
                <button
                  type="button"
                  className="btn-inquire-empty-date"
                  onClick={() => loadMonthAvailability(currentMonthMeta.key)}
                >
                  Retry Availability Check
                </button>
              </div>
            ) : selectedDateIso < todayIso ? (
              <div className="cal-no-dates-dashed-box">
                <span className="cal-color-status-badge badge-past">Past Date</span>
                <h3 className="cal-no-dates-heading">{selectedDayDisplayTitle}</h3>
                <p className="cal-no-dates-desc">This date has already passed and cannot be booked.</p>
              </div>
            ) : selectedDaySummary?.calendarColor === 'green' ? (
              <div className="cal-published-slots-view">
                <div className="slots-view-header">
                  <div>
                    <span className="cal-color-status-badge badge-green">Available</span>
                    <h4 className="slots-date-title">{selectedDayDisplayTitle}</h4>
                    {selectedDaySummary.bookedCount > 0 && (
                      <p className="slots-partial-note">
                        Partially booked &mdash; {selectedDaySummary.availableSlots.length} open slot
                        {selectedDaySummary.availableSlots.length === 1 ? '' : 's'} remaining ({selectedDaySummary.bookedCount} booked).
                      </p>
                    )}
                  </div>
                  <span className="slots-count-badge">
                    <IconCheck size={14} />
                    <span>
                      {selectedDaySummary.availableSlots.length}{' '}
                      {selectedDaySummary.availableSlots.length === 1 ? 'Slot Open' : 'Slots Open'}
                    </span>
                  </span>
                </div>

                {effectiveSlotConfirmedMsg && (
                  <div className="slot-lockin-alert">
                    <IconCheck size={15} />
                    <span>{effectiveSlotConfirmedMsg}</span>
                  </div>
                )}

                <div className="slots-cards-list">
                  {(selectedDaySummary.slots || []).map((slot, idx) => {
                    const isOpen = String(slot.status).toLowerCase() === 'available';
                    const isBooked = String(slot.status).toLowerCase() === 'booked';
                    const isSelectedSlot = isOpen && effectiveSelectedSlotTime === slot.slot_time;

                    return (
                      <div
                        key={slot.id ?? `${slot.slot_time}-${idx}`}
                        className={`slot-display-item ${isSelectedSlot ? 'slot-active' : ''} ${!isOpen ? 'slot-booked' : ''}`}
                        onClick={() => isOpen && handleSelectSlot(slot)}
                        style={{ cursor: isOpen ? 'pointer' : 'default' }}
                      >
                        <div className="slot-meta">
                          <div className="slot-name-heading">{getReadableSlotTitle(slot, idx)}</div>
                        </div>

                        <div className="slot-action-col">
                          <span className={`slot-status-pill ${isOpen ? 'pill-available' : isBooked ? 'pill-booked' : 'pill-unavailable'}`}>
                            {isOpen ? 'Available' : isBooked ? 'Booked' : 'Unavailable'}
                          </span>
                          {isOpen ? (
                            <button
                              type="button"
                              className="btn-book-slot-mini"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectSlot(slot);
                              }}
                            >
                              Select Slot &rarr;
                            </button>
                          ) : (
                            <span className="booked-closed-text">
                              {isBooked ? 'Already Booked' : 'Unavailable'}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="slots-view-footer">
                  <a href="#booking" className="btn btn-reserve-selected-date">
                    Proceed to Booking Form &darr;
                  </a>
                </div>
              </div>
            ) : selectedDaySummary?.calendarColor === 'red' ? (
              <div className="cal-status-state-box cal-red-booked-box">
                <span className="cal-color-status-badge badge-red">Booked</span>
                <h3 className="cal-no-dates-heading">{selectedDayDisplayTitle} — Fully Booked</h3>
                <p className="cal-no-dates-desc">
                  {selectedDaySummary.statusReason || 'All published speaking slots on this date are booked. Booking is not permitted on this date.'}
                </p>
                {selectedDaySummary.slots?.length > 0 && (
                  <div className="slots-cards-list readonly-slots-list">
                    {selectedDaySummary.slots.map((slot, idx) => (
                      <div key={slot.id ?? idx} className="slot-display-item slot-booked">
                        <div className="slot-meta">
                          <div className="slot-name-heading">{getReadableSlotTitle(slot, idx)}</div>
                        </div>
                        <div className="slot-action-col">
                          <span className="slot-status-pill pill-booked">Booked</span>
                          <span className="booked-closed-text">Reserved</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="cal-status-state-box cal-yellow-unavailable-box">
                <span className="cal-color-status-badge badge-yellow">Unavailable</span>
                <h3 className="cal-no-dates-heading">{selectedDayDisplayTitle} — Not Open for Booking</h3>
                <p className="cal-no-dates-desc">
                  {selectedDaySummary?.statusReason || 'This date is closed, manually blocked, or has no open speaking slots published.'}
                </p>
                {selectedDaySummary?.bookedCount > 0 && (
                  <p className="slots-partial-note">
                    Note: {selectedDaySummary.bookedCount} previously confirmed session{selectedDaySummary.bookedCount === 1 ? '' : 's'} remain preserved on this date, while remaining capacity is closed.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
