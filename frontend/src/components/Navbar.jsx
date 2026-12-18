import React, { useState, useEffect } from 'react';
import { IconMenu, IconClose, IconUser, IconShield } from './Icons';
import { LoginModal } from './LoginModal';

export const Navbar = () => {
  const [scrolled, setScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState('#hero');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [userSession, setUserSession] = useState(() => {
    try {
      const saved = localStorage.getItem('mvr_auth_session');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    const handleAuthChange = (e) => {
      setUserSession(e.detail || null);
    };
    window.addEventListener('mvr-auth-changed', handleAuthChange);
    return () => window.removeEventListener('mvr-auth-changed', handleAuthChange);
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);

      const sectionIds = ['#hero', '#services', '#bookstore', '#availability', '#booking', '#media', '#about'];
      const scrollPos = window.scrollY + 160;
      for (let i = sectionIds.length - 1; i >= 0; i--) {
        const el = document.querySelector(sectionIds[i]);
        if (el && el.offsetTop <= scrollPos) {
          setActiveSection(sectionIds[i]);
          break;
        }
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => {
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  const navLinks = [
    { label: 'Home', href: '#hero' },
    { label: 'Services', href: '#services' },
    { label: 'Book Purchase', href: '#bookstore', highlight: true },
    { label: 'Availability', href: '#availability' },
    { label: 'Booking', href: '#booking' },
    { label: 'Media', href: '#media' },
    { label: 'About', href: '#about' },
  ];

  const handleLinkClick = () => {
    setMobileMenuOpen(false);
  };



  return (
    <>
      <header className={`navbar-header ${scrolled ? 'navbar-scrolled' : ''}`}>
        <div className="container navbar-container">
          {/* Brand Logo: Madurai V Ramakrishnan (MVR) */}
          <a href="#hero" className="navbar-brand mvr-brand" aria-label="Madurai V Ramakrishnan (MVR) - Home">
            <div className="brand-logo-mvr">
              <span className="brand-mvr-acronym">MVR</span>
              <span className="brand-mvr-divider" aria-hidden="true" />
              <div className="brand-mvr-details">
                <span className="brand-mvr-first">MADURAI V</span>
                <span className="brand-mvr-last">RAMAKRISHNAN</span>
              </div>
            </div>
          </a>

          {/* Desktop Navigation Links */}
          <nav className="navbar-nav desktop-nav" aria-label="Main Navigation">
            {navLinks.map((link) => {
              const isActive = activeSection === link.href;
              return (
                <a
                  key={link.label}
                  href={link.href}
                  className={`nav-link ${isActive ? 'active' : ''} ${link.highlight ? 'nav-link-bookstore' : ''}`}
                  onClick={() => setActiveSection(link.href)}
                >
                  {link.highlight && <span className="nav-book-icon" aria-hidden="true">📚 </span>}
                  {link.label}
                </a>
              );
            })}
          </nav>

          {/* Right-Top Actions: Login Button + Booking CTA */}
          <div className="navbar-actions">
            <button
              type="button"
              className={`btn btn-login-nav ${userSession ? (userSession.role === 'admin' ? 'btn-login-active btn-login-admin' : 'btn-login-active') : ''}`}
              onClick={() => setLoginModalOpen(true)}
              aria-label={userSession ? (userSession.role === 'admin' ? 'Administrator Control Console' : `User Portal: ${userSession.name || userSession.email}`) : "User & Admin Portal Login"}
              title={userSession ? (userSession.role === 'admin' ? 'Active Root Administrator Session - Click to open Console' : `Signed in as ${userSession.name || userSession.email}`) : "Sign In or Create Account"}
            >
              {userSession?.role === 'admin' ? (
                <IconShield size={16} className="btn-icon admin-icon" />
              ) : (
                <IconUser size={16} className="btn-icon" />
              )}
              <span>
                {userSession
                  ? (userSession.role === 'admin' ? 'Admin Console' : (userSession.name?.split(' ')[0] || userSession.email?.split('@')[0] || 'My Account'))
                  : 'Login'}
              </span>
              {userSession && <span className={`nav-online-dot ${userSession.role === 'admin' ? 'admin-online-dot' : ''}`} aria-hidden="true" />}
            </button>

            <a href="#contact" className="btn btn-pill-nav">
              Contact Now
            </a>

            {/* Mobile Menu Button */}
            <button
              type="button"
              className="mobile-toggle-btn"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <IconClose size={24} /> : <IconMenu size={24} />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        <div className={`mobile-nav-drawer ${mobileMenuOpen ? 'open' : ''}`} aria-hidden={!mobileMenuOpen} inert={!mobileMenuOpen}>
          <div className="mobile-nav-inner">
            {navLinks.map((link) => {
              const isActive = activeSection === link.href;
              return (
                <a
                  key={link.label}
                  href={link.href}
                  className={`mobile-nav-link ${isActive ? 'active' : ''} ${link.highlight ? 'mobile-nav-bookstore' : ''}`}
                  onClick={() => {
                    setActiveSection(link.href);
                    handleLinkClick();
                  }}
                >
                  {link.highlight && <span aria-hidden="true">📚 </span>}
                  {link.label}
                </a>
              );
            })}

            <button
              type="button"
              className={`btn btn-secondary mobile-login-btn ${userSession ? (userSession.role === 'admin' ? 'btn-login-active btn-login-admin' : 'btn-login-active') : ''}`}
              onClick={() => {
                setMobileMenuOpen(false);
                setLoginModalOpen(true);
              }}
            >
              {userSession?.role === 'admin' ? <IconShield size={16} /> : <IconUser size={16} />}
              <span>
                {userSession
                  ? (userSession.role === 'admin' ? '🛡️ Admin Control Console' : `Account: ${userSession.name || userSession.email}`)
                  : 'Login to Portal'}
              </span>
              {userSession && <span className={`nav-online-dot ${userSession.role === 'admin' ? 'admin-online-dot' : ''}`} aria-hidden="true" />}
            </button>
            <a
              href="#contact"
              className="btn btn-primary mobile-cta-btn"
              onClick={handleLinkClick}
            >
              Contact Now
            </a>
          </div>
        </div>
      </header>

      {/* Portal Login Modal */}
      <LoginModal
        isOpen={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
      />
    </>
  );
};
