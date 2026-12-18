import React, { useState } from 'react';
import { IconMail, IconPhone, IconMapPin, IconCheck } from './Icons';

export const ContactSection = () => {
  const [contactForm, setContactForm] = useState({
    fullName: '',
    email: '',
    subject: '',
    message: ''
  });

  const [formStatus, setFormStatus] = useState({
    submitted: false,
    error: null
  });

  const handleChange = (e) => {
    const { name, value } = e.target;
    setContactForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleContactSubmit = (e) => {
    e.preventDefault();
    if (!contactForm.fullName || !contactForm.email || !contactForm.message) {
      setFormStatus({ submitted: false, error: 'Please fill in all required fields.' });
      return;
    }

    // Client-side UI validation feedback
    setFormStatus({ submitted: true, error: null });
  };

  const contactCards = [
    {
      icon: IconMail,
      title: 'Email Desk',
      value: 'eethalentertainers@gmail.com',
      link: 'mailto:eethalentertainers@gmail.com'
    },
    {
      icon: IconPhone,
      title: 'Booking Line',
      value: '+91 9751815145',
      link: 'tel:+919751815145'
    },
    {
      icon: IconMapPin,
      title: 'Location',
      value: 'Chennai & Madurai',
      link: '#contact'
    }
  ];

  return (
    <section id="contact" className="contact-section" draggable="false" onDragStart={(e) => e.preventDefault()}>
      <div className="container">
        <div className="section-header">
          <span className="section-tag">Contact</span>
          <h2 className="section-title">Get In Touch</h2>
        </div>

        <div className="contact-grid">
          {/* Left Column: Contact Cards */}
          <div className="contact-info-col">
            <div className="contact-cards-stack">
              {contactCards.map((c, idx) => {
                const Icon = c.icon;
                return (
                  <div
                    key={idx}
                    className="contact-card-item"
                    draggable="false"
                    onDragStart={(e) => e.preventDefault()}
                  >
                    <div className="contact-card-icon" draggable="false">
                      <Icon size={20} />
                    </div>
                    <div className="contact-card-details">
                      <div className="contact-card-title">{c.title}</div>
                      {c.link && c.link !== '#contact' ? (
                        <a
                          href={c.link}
                          className="contact-card-value"
                          draggable="false"
                          onDragStart={(e) => e.preventDefault()}
                        >
                          {c.value}
                        </a>
                      ) : (
                        <span className="contact-card-value" style={{ cursor: 'default' }}>{c.value}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Contact Form */}
          <div className="contact-form-col">
            <div className="contact-form-card">
              <h3 className="form-card-title">Send a Direct Message</h3>

              {formStatus.submitted ? (
                <div className="form-success-banner">
                  <span className="success-icon"><IconCheck size={24} /></span>
                  <h4>Message Format Validated</h4>
                  <p>
                    Thank you, <strong>{contactForm.fullName}</strong>. Your message preview is recorded on this page.
                    Once backend message routing is linked, this will dispatch directly to the email desk.
                  </p>
                  <button
                    type="button"
                    className="btn btn-navy"
                    onClick={() => {
                      setFormStatus({ submitted: false, error: null });
                      setContactForm({ fullName: '', email: '', subject: '', message: '' });
                    }}
                  >
                    Send Another Message
                  </button>
                </div>
              ) : (
                <form onSubmit={handleContactSubmit} className="contact-direct-form" noValidate>
                  {formStatus.error && (
                    <div className="form-alert-error">{formStatus.error}</div>
                  )}

                  <div className="form-group">
                    <label htmlFor="fullName" className="form-label">Full Name</label>
                    <input
                      type="text"
                      id="fullName"
                      name="fullName"
                      placeholder="e.g. Meera Raman"
                      value={contactForm.fullName}
                      onChange={handleChange}
                      className="form-control"
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="contactEmail" className="form-label">Email Address</label>
                    <input
                      type="email"
                      id="contactEmail"
                      name="email"
                      placeholder="e.g. meera@organization.org"
                      value={contactForm.email}
                      onChange={handleChange}
                      className="form-control"
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="subject" className="form-label">Inquiry Subject</label>
                    <input
                      type="text"
                      id="subject"
                      name="subject"
                      placeholder="e.g. Motivational Speaker Inquiry for Annual Summit 2026"
                      value={contactForm.subject}
                      onChange={handleChange}
                      className="form-control"
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="message" className="form-label">Message Details</label>
                    <textarea
                      id="message"
                      name="message"
                      rows="4"
                      placeholder="Share your event objectives, expected attendees, location, or any specific questions..."
                      value={contactForm.message}
                      onChange={handleChange}
                      className="form-control"
                      required
                    ></textarea>
                  </div>

                  <button type="submit" className="btn btn-primary btn-block">
                    Send Inquiry Message
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
