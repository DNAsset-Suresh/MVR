import React, { useState } from 'react';
import { IconBriefcase, IconYouth, IconTeam, IconArrowRight, IconCheck, IconClose } from './Icons';

export const Services = () => {
  const [selectedService, setSelectedService] = useState(null);

  const services = [
    {
      id: 'corporate',
      title: 'Corporate Workshops',
      icon: IconBriefcase,
      color: 'blue',
      badge: 'Executive & Enterprises',
      shortDesc: 'Ownership, executive communication, and leadership workshops for teams.',
      fullDesc: 'Custom-designed for corporate executives, managers, and cross-functional teams. Topics focus on navigating high-pressure environments, fostering strategic alignment, cultivating visionary communication, and building psychological safety across global operations.',
      highlights: [
        'Strategic Alignment & Accountability',
        'Navigating Rapid Change & Uncertainty',
        'Executive Presence & Persuasive Storytelling',
        'Interactive Breakout Simulations'
      ],
      duration: 'Half-Day (3.5 hrs) or Full-Day Intensive'
    },
    {
      id: 'youth',
      title: 'Youth Motivation',
      icon: IconYouth,
      color: 'coral',
      badge: 'Universities & Youth Summits',
      shortDesc: 'High-energy sessions building self-belief, focus, and resilience in students.',
      fullDesc: 'Tailored specifically for universities, colleges, and youth forums. Designed to dispel career anxiety, inspire disciplined action, overcome fear of failure, and instill strong character ethics alongside modern technological ambition.',
      highlights: [
        'Overcoming Failure & Mental Blocks',
        'Digital Era Focus & Habit Mastery',
        'Unlocking Peak Personal Potential',
        'Bilingual Engagement in Tamil & English'
      ],
      duration: '90 - 120 Minutes Session + Q&A'
    },
    {
      id: 'teambuilding',
      title: 'Team Building',
      icon: IconTeam,
      color: 'amber',
      badge: 'Teams & Departments',
      shortDesc: 'Experiential workshops to break silos and elevate team collaboration.',
      fullDesc: 'An experiential session blending stage storytelling with dynamic interactive activities. Teams learn the nuances of cross-generational synergy, empathetic listening, constructive conflict resolution, and shared mission commitment.',
      highlights: [
        'Breaking Communication Silos',
        'Empathy-Driven Problem Solving',
        'Strengthening Cross-Team Trust',
        'Shared Purpose Alignment'
      ],
      duration: '2 to 4 Hours Experiential Workshop'
    }
  ];

  return (
    <section id="services" className="services-section">
      <div className="container">
        <div className="section-header">
          <span className="section-tag">Services</span>
          <h2 className="section-title">Speaking Services</h2>
        </div>

        <div className="services-grid">
          {services.map((service) => {
            const Icon = service.icon;
            return (
              <div key={service.id} className={`service-card card-accent-${service.color}`}>
                <div className="service-card-header">
                  <div className={`service-icon-box bg-icon-${service.color}`}>
                    <Icon size={20} />
                  </div>
                  <h3 className="service-title">{service.title}</h3>
                </div>

                <p className="service-description">{service.shortDesc}</p>

                <div className="service-actions">
                  <button
                    type="button"
                    className="service-learn-more-btn"
                    onClick={() => setSelectedService(service)}
                  >
                    <span>Learn More</span>
                    <IconArrowRight size={14} />
                  </button>
                  <a href="#booking" className="service-quick-book-link">
                    Book &rarr;
                  </a>
                </div>
              </div>
            );
          })}
        </div>

        {/* Modal for "Learn More" details */}
        {selectedService && (
          <div className="service-modal-backdrop" onClick={() => setSelectedService(null)}>
            <div
              className="service-modal-card"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="modal-service-title"
            >
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setSelectedService(null)}
                aria-label="Close service details"
              >
                <IconClose size={22} />
              </button>

              <div className="modal-header">
                <span className="modal-badge">{selectedService.badge}</span>
                <h3 id="modal-service-title" className="modal-title">{selectedService.title}</h3>
                <p className="modal-duration">Standard Duration: <strong>{selectedService.duration}</strong></p>
              </div>

              <div className="modal-body">
                <p className="modal-full-desc">{selectedService.fullDesc}</p>

                <h4 className="modal-highlights-heading">Key Session Takeaways:</h4>
                <ul className="modal-highlights-list">
                  {selectedService.highlights.map((h, i) => (
                    <li key={i} className="highlight-item">
                      <span className="highlight-check"><IconCheck size={14} /></span>
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="modal-footer">
                <a
                  href="#booking"
                  className="btn btn-primary"
                  onClick={() => setSelectedService(null)}
                >
                  Book {selectedService.title}
                </a>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setSelectedService(null)}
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
