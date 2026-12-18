import React, { useState } from 'react';
import { IconMapPin, IconClock, IconArrowRight, IconClose } from './Icons';

export const UpcomingEvents = () => {
  const [activeEvent, setActiveEvent] = useState(null);

  const events = [
    {
      id: 'event-1',
      title: 'Elevate Leadership Summit',
      date: 'Oct 28, 2026',
      monthYear: 'OCT 2026',
      location: 'ITC Grand Chola, Chennai / Hybrid',
      time: '09:30 AM - 04:30 PM IST',
      category: 'Executive Leadership',
      description: 'Annual gathering of industry visionaries, CXOs, and entrepreneurs focusing on transformative leadership in the age of intelligent automation.',
      agenda: 'Special Address: Leading with Conviction • Executive Panel • Open Interactive Dialogue',
      seatsStatus: 'Sample Registration Only'
    },
    {
      id: 'event-2',
      title: 'Youth Empowerment Day',
      date: 'Nov 14, 2026',
      monthYear: 'NOV 2026',
      location: 'University Convention Hall, Coimbatore',
      time: '10:00 AM - 01:00 PM IST',
      category: 'Youth & Academic',
      description: 'High-voltage motivational session for over 2,000 university students and early-career changemakers on passion, purpose, and digital discipline.',
      agenda: 'Opening Firestarter Address • Q&A Session in Tamil & English • Mentorship Blueprint',
      seatsStatus: 'Academic Pass (Demo)'
    },
    {
      id: 'event-3',
      title: 'Future Forward Forum',
      date: 'Dec 05, 2026',
      monthYear: 'DEC 2026',
      location: 'Bengaluru International Exhibition Centre',
      time: '11:00 AM - 05:00 PM IST',
      category: 'Innovation & Growth',
      description: 'Cross-industry symposium exploring human resilience, organizational agility, and unlocking peak potential across global teams.',
      agenda: 'Featured Speech: Beyond Disruption • Culture Masterclass • Networking Mixer',
      seatsStatus: 'Sample Schedule'
    }
  ];

  return (
    <section id="events" className="events-section">
      <div className="container">
        <div className="section-header">
          <span className="section-tag">Upcoming Events</span>
          <h2 className="section-title">Join Us Live</h2>
        </div>

        <div className="events-grid">
          {events.map((evt) => (
            <div key={evt.id} className="event-card">
              <div className="event-date-pill">
                <span className="event-month">{evt.date}</span>
              </div>

              <div className="event-body">
                <h3 className="event-title">{evt.title}</h3>

                <div className="event-meta-info">
                  <div className="meta-line">
                    <IconMapPin size={15} className="meta-icon" />
                    <span>{evt.location}</span>
                  </div>
                  <div className="meta-line">
                    <IconClock size={15} className="meta-icon" />
                    <span>{evt.time}</span>
                  </div>
                </div>

                <div className="event-footer">
                  <button
                    type="button"
                    className="btn btn-navy event-details-btn"
                    onClick={() => setActiveEvent(evt)}
                  >
                    <span>Details</span>
                    <IconArrowRight size={14} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Event Details Modal */}
        {activeEvent && (
          <div className="service-modal-backdrop" onClick={() => setActiveEvent(null)}>
            <div
              className="service-modal-card"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="modal-event-title"
            >
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setActiveEvent(null)}
                aria-label="Close event details"
              >
                <IconClose size={22} />
              </button>

              <div className="modal-header">
                <span className="modal-badge">{activeEvent.category}</span>
                <h3 id="modal-event-title" className="modal-title">{activeEvent.title}</h3>
                <p className="modal-duration">Date: <strong>{activeEvent.date}</strong> | {activeEvent.time}</p>
              </div>

              <div className="modal-body">
                <p className="modal-full-desc">{activeEvent.description}</p>

                <div className="event-detail-box">
                  <h4>Venue Location:</h4>
                  <p>{activeEvent.location}</p>
                </div>

                <div className="event-detail-box">
                  <h4>Session Outline:</h4>
                  <p>{activeEvent.agenda}</p>
                </div>

                <div className="event-demo-alert">
                  <strong>Notice:</strong> This is an illustrative event schedule preview. No ticket transactions or backend slot reservations occur in this demo state.
                </div>
              </div>

              <div className="modal-footer">
                <a
                  href="#booking"
                  className="btn btn-primary"
                  onClick={() => setActiveEvent(null)}
                >
                  Inquire for Similar Event
                </a>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setActiveEvent(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
