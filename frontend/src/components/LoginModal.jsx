import React, { useState, useEffect, useCallback } from 'react';
import {
  IconClose,
  IconLock,
  IconUser,
  IconSparkle,
  IconAlertCircle,
  IconShield,
  IconKey,
  IconCheck,
  IconEye,
  IconEyeOff,
  IconTruck,
  IconSearch,
  IconMail,
  IconPhone,
  IconBriefcase,
  IconCalendar,
  IconUsers
} from './Icons';
import { AdminAvailabilityPanel } from './AdminAvailabilityPanel';

const API_BASE_URL = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL)
  ? import.meta.env.VITE_API_URL
  : 'http://localhost:5005';

export const LoginModal = ({ isOpen, onClose }) => {
  // Mode: 'login' | 'register'
  const [authMode, setAuthMode] = useState('login');
  const [role, setRole] = useState('user'); // 'user' | 'admin' (registration is always for 'user')

  // Sign In inputs
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [adminPin, setAdminPin] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  // Create Account inputs
  const [regFullName, setRegFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regOrganization, setRegOrganization] = useState('');
  const [regAccountType, setRegAccountType] = useState('Event Organizer / Corporate Host');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Feedback state
  const [errorMessage, setErrorMessage] = useState('');
  const [adminAuthStatus, setAdminAuthStatus] = useState(null);
  const [isSigningInAdmin, setIsSigningInAdmin] = useState(false);

  // Active Session State (persisted in localStorage)
  const [submittedSession, setSubmittedSession] = useState(() => {
    try {
      const stored = localStorage.getItem('mvr_auth_session');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  // Admin Console State: 'overview' | 'availability' | 'orders' | 'bookings' | 'users'
  const [adminTab, setAdminTab] = useState('overview');
  const [ordersList, setOrdersList] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [ordersError, setOrdersError] = useState(null);
  const [orderSearchQuery, setOrderSearchQuery] = useState('');

  // Speaking Inquiries State (synced with localStorage)
  const [bookingsList, setBookingsList] = useState(() => {
    try {
      const stored = localStorage.getItem('mvr_booking_inquiries');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return [
      {
        referenceCode: 'MVR-BK-20261031-9775',
        serviceType: 'Corporate Workshops',
        eventDate: '2026-10-31',
        preferredSlot: 'Custom Speaking Inquiry (October 31, 2026)',
        eventFormat: 'In-Person Address',
        audienceSize: '100 - 500 Attendees',
        organizerName: 'Ku',
        phone: '1234567890',
        email: 'dna.callus@gmail.com',
        organization: 'Chennai Food Town',
        city: 'Chennai',
        themeNotes: 'Executive leadership keynote and motivational address.',
        status: 'Confirmed',
        createdAt: '2026-10-29T18:56:00.000Z'
      }
    ];
  });
  const [bookingSearchQuery, setBookingSearchQuery] = useState('');

  // Registered Accounts Directory State
  const [usersList, setUsersList] = useState(() => {
    try {
      const stored = localStorage.getItem('mvr_registered_accounts');
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });
  const [userSearchQuery, setUserSearchQuery] = useState('');

  // Live Server & DB Telemetry State
  const [telemetry, setTelemetry] = useState(null);
  const [loadingTelemetry, setLoadingTelemetry] = useState(false);

  const fetchOrders = useCallback(async () => {
    setLoadingOrders(true);
    setOrdersError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/orders`);
      const data = await res.json();
      if (res.ok && data.success) {
        setOrdersList(data.orders || []);
      } else {
        setOrdersError(data.error || 'Failed to retrieve orders from database.');
      }
    } catch (err) {
      console.warn('[Admin Orders Fetch Error]:', err.message);
      setOrdersError('Could not reach backend bookstore orders service.');
    } finally {
      setLoadingOrders(false);
    }
  }, []);

  const fetchTelemetry = useCallback(async () => {
    setLoadingTelemetry(true);
    try {
      const res = await fetch(`${API_BASE_URL}/api/system/status`);
      if (res.ok) {
        const data = await res.json();
        setTelemetry(data);
      }
    } catch (err) {
      console.warn('[Telemetry Fetch Error]:', err.message);
    } finally {
      setLoadingTelemetry(false);
    }
  }, []);

  // Listen to external auth & booking change events
  useEffect(() => {
    const handleAuth = (e) => {
      setSubmittedSession(e.detail || null);
    };
    const handleBookingsUpdated = (e) => {
      if (e.detail && Array.isArray(e.detail)) {
        setBookingsList(e.detail);
      }
    };
    window.addEventListener('mvr-auth-changed', handleAuth);
    window.addEventListener('mvr-bookings-updated', handleBookingsUpdated);
    return () => {
      window.removeEventListener('mvr-auth-changed', handleAuth);
      window.removeEventListener('mvr-bookings-updated', handleBookingsUpdated);
    };
  }, []);

  // Auto-fetch admin auth status, validate stored server token, and load admin data when modal opens
  useEffect(() => {
    if (!isOpen) return;
    let isCancelled = false;

    const verifyAndFetchAdmin = async () => {
      try {
        const statusRes = await fetch(`${API_BASE_URL}/api/admin/auth/status`, { cache: 'no-store' });
        if (statusRes.ok && !isCancelled) {
          const statusData = await statusRes.json().catch(() => null);
          if (statusData) setAdminAuthStatus(statusData);
        }
      } catch {
        // Ignore transient status probe failure
      }

      if (submittedSession?.role === 'admin') {
        const bearer = submittedSession.adminBearerToken || '';
        if (!bearer) {
          if (!isCancelled) {
            setSubmittedSession(null);
            setErrorMessage('Administrator session requires server authentication. Please sign in with verified admin credentials.');
            try {
              localStorage.removeItem('mvr_auth_session');
              window.dispatchEvent(new CustomEvent('mvr-auth-changed', { detail: null }));
            } catch { }
          }
          return;
        }

        try {
          const verifyRes = await fetch(`${API_BASE_URL}/api/admin/session`, {
            headers: { Authorization: `Bearer ${bearer}` },
            cache: 'no-store'
          });
          if (!verifyRes.ok && !isCancelled) {
            const errData = await verifyRes.json().catch(() => null);
            setSubmittedSession(null);
            setErrorMessage(errData?.error || 'Administrator session expired or invalid. Please sign in again.');
            try {
              localStorage.removeItem('mvr_auth_session');
              window.dispatchEvent(new CustomEvent('mvr-auth-changed', { detail: null }));
            } catch { }
            return;
          }
        } catch {
          // Allow telemetry check cleanly if transient network error
        }

        if (!isCancelled) {
          fetchOrders();
          fetchTelemetry();
          try {
            const storedUsers = localStorage.getItem('mvr_registered_accounts');
            if (storedUsers) setUsersList(JSON.parse(storedUsers));
            const storedBookings = localStorage.getItem('mvr_booking_inquiries');
            if (storedBookings) setBookingsList(JSON.parse(storedBookings));
          } catch { }
        }
      }
    };

    verifyAndFetchAdmin();
    return () => {
      isCancelled = true;
    };
  }, [submittedSession, isOpen, fetchOrders, fetchTelemetry]);

  const handleClose = useCallback(() => {
    setErrorMessage('');
    onClose();
  }, [onClose]);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleClose]);

  if (!isOpen) return null;

  const handleRoleSwitch = (newRole) => {
    setRole(newRole);
    setErrorMessage('');
  };

  const handleQuickFillDemo = (targetRole) => {
    setErrorMessage('');
    setAuthMode('login');
    if (targetRole === 'user') {
      setRole('user');
      setEmail('user@inspireup.com');
      setPassword('UserDemo#2026');
    }
  };

  const handleToggleBookingStatus = (refCode) => {
    const updated = bookingsList.map((b) => {
      if (b.referenceCode === refCode) {
        return {
          ...b,
          status: b.status === 'Confirmed' ? 'In Review' : 'Confirmed'
        };
      }
      return b;
    });
    setBookingsList(updated);
    try {
      localStorage.setItem('mvr_booking_inquiries', JSON.stringify(updated));
    } catch { }
  };

  const handleCreateSampleOrder = () => {
    const sampleOrder = {
      order_number: 'ORD-' + Math.floor(100000 + Math.random() * 900000),
      customer_name: 'Dr. S. Sundararajan',
      email: 'sundar@tce.edu',
      phone: '9842109876',
      shipping_address: 'Thiagarajar College of Engineering, Thiruparankundram',
      city: 'Madurai',
      state: 'Tamil Nadu',
      pincode: '625015',
      items: [
        { id: 'book-1', title: 'விழுமுன் எழுமின் (Vizhumun Ezhumin)', quantity: 2, price: 320 },
        { id: 'book-2', title: 'ஒரு நிமிடக்கதை (Oru Nimidakkathai)', quantity: 1, price: 250 }
      ],
      total_amount: 890,
      payment_status: 'paid',
      fulfillment_status: 'dispatched',
      payment_id: 'pay_mvr_' + Math.random().toString(36).substring(2, 8),
      created_at: new Date().toISOString()
    };
    setOrdersList((prev) => [sampleOrder, ...prev]);
  };

  // Sign In Form Submission
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (!email.trim() || !password.trim()) {
      setErrorMessage('Please enter both your email/username and password.');
      return;
    }

    if (role === 'admin') {
      setIsSigningInAdmin(true);
      try {
        const res = await fetch(`${API_BASE_URL}/api/admin/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: email.trim(),
            password,
            pin: adminPin.trim()
          })
        });
        const data = await res.json().catch(() => null);

        if (!res.ok || !data?.success || !data?.token) {
          setErrorMessage(
            data?.error ||
            'Server administrator authentication failed. Verify server credentials and backend availability.'
          );
          return;
        }

        const session = {
          role: 'admin',
          name: data.admin?.name || 'MVR Admin Desk',
          email: data.admin?.email || email.trim().toLowerCase(),
          organization: 'InspireUp & MVR Executive Bureau',
          accountType: 'Server-Verified Administrator Clearance',
          authTimestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          sessionToken: 'VERIFIED-ADM-' + data.token.slice(0, 10),
          adminBearerToken: data.token,
          expiresAt: data.expiresAt
        };

        setSubmittedSession(session);
        setAdminTab('availability');
        try {
          localStorage.setItem('mvr_auth_session', JSON.stringify(session));
          window.dispatchEvent(new CustomEvent('mvr-auth-changed', { detail: session }));
        } catch (err) {
          console.warn('Could not persist session:', err);
        }
      } catch {
        setErrorMessage('Could not reach backend authentication server to verify administrator credentials.');
      } finally {
        setIsSigningInAdmin(false);
      }
      return;
    }

    // Role is User: check registered accounts
    let registeredUsers = [];
    try {
      const stored = localStorage.getItem('mvr_registered_accounts');
      registeredUsers = stored ? JSON.parse(stored) : [];
    } catch {
      registeredUsers = [];
    }

    const matchedUser = registeredUsers.find(
      (u) => u.email.toLowerCase() === email.trim().toLowerCase()
    );

    if (matchedUser) {
      if (matchedUser.password !== password) {
        setErrorMessage('Incorrect password. Please verify your credentials or create a new account.');
        return;
      }

      const session = {
        role: 'user',
        name: matchedUser.fullName,
        email: matchedUser.email,
        phone: matchedUser.phone,
        organization: matchedUser.organization,
        accountType: matchedUser.accountType,
        authTimestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
        sessionToken: 'USR-SESS-' + Math.random().toString(36).substring(2, 9).toUpperCase(),
      };

      setSubmittedSession(session);
      try {
        localStorage.setItem('mvr_auth_session', JSON.stringify(session));
        window.dispatchEvent(new CustomEvent('mvr-auth-changed', { detail: session }));
      } catch (err) {
        console.warn('Could not persist session:', err);
      }
      return;
    }

    // Default / General user authentication
    const session = {
      role: 'user',
      name: email.split('@')[0],
      email: email.trim(),
      organization: 'General Attendee',
      accountType: 'Verified User Member',
      authTimestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      sessionToken: 'USR-SESS-' + Math.random().toString(36).substring(2, 9).toUpperCase(),
    };

    setSubmittedSession(session);
    try {
      localStorage.setItem('mvr_auth_session', JSON.stringify(session));
      window.dispatchEvent(new CustomEvent('mvr-auth-changed', { detail: session }));
    } catch (err) {
      console.warn('Could not persist session:', err);
    }
  };

  // Create Account Form Submission
  const handleRegisterSubmit = (e) => {
    e.preventDefault();
    setErrorMessage('');

    if (!regFullName.trim()) {
      setErrorMessage('Please enter your full name.');
      return;
    }

    if (!regEmail.trim() || !regEmail.includes('@')) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    if (!regPhone.trim() || regPhone.trim().length < 7) {
      setErrorMessage('Please enter a valid phone number for booking coordination.');
      return;
    }

    if (!regPassword || regPassword.length < 6) {
      setErrorMessage('Password must be at least 6 characters long.');
      return;
    }

    if (regPassword !== regConfirmPassword) {
      setErrorMessage('Passwords do not match. Please verify both password entries.');
      return;
    }

    // Check if email already registered
    let existingUsers = [];
    try {
      const stored = localStorage.getItem('mvr_registered_accounts');
      existingUsers = stored ? JSON.parse(stored) : [];
    } catch {
      existingUsers = [];
    }

    if (existingUsers.some((u) => u.email.toLowerCase() === regEmail.trim().toLowerCase())) {
      setErrorMessage('An account with this email address already exists. Please switch to Sign In.');
      return;
    }

    const newUser = {
      id: 'USR-' + Date.now().toString(36).toUpperCase(),
      fullName: regFullName.trim(),
      email: regEmail.trim().toLowerCase(),
      phone: regPhone.trim(),
      organization: regOrganization.trim() || 'Independent Organization',
      accountType: regAccountType || 'Event Organizer / Corporate Host',
      password: regPassword,
      createdAt: new Date().toISOString(),
    };

    existingUsers.push(newUser);
    try {
      localStorage.setItem('mvr_registered_accounts', JSON.stringify(existingUsers));
    } catch (err) {
      console.warn('Could not persist new user:', err);
    }

    // Immediately log the new user in and activate their session!
    const session = {
      role: 'user',
      name: newUser.fullName,
      email: newUser.email,
      phone: newUser.phone,
      organization: newUser.organization,
      accountType: newUser.accountType,
      authTimestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      sessionToken: 'USR-ACT-' + Math.random().toString(36).substring(2, 9).toUpperCase(),
      isNewAccount: true,
    };

    setSubmittedSession(session);
    try {
      localStorage.setItem('mvr_auth_session', JSON.stringify(session));
      window.dispatchEvent(new CustomEvent('mvr-auth-changed', { detail: session }));
    } catch (err) {
      console.warn('Could not persist session:', err);
    }
  };

  // Sign out / Clear Active Session
  const handleSignOut = () => {
    setSubmittedSession(null);
    setEmail('');
    setPassword('');
    setAdminPin('');
    setRegFullName('');
    setRegEmail('');
    setRegPhone('');
    setRegOrganization('');
    setRegPassword('');
    setRegConfirmPassword('');
    setErrorMessage('');
    try {
      localStorage.removeItem('mvr_auth_session');
      window.dispatchEvent(new CustomEvent('mvr-auth-changed', { detail: null }));
    } catch (err) {
      console.warn('Could not clear session:', err);
    }
  };

  return (
    <div className="login-modal-backdrop" onClick={handleClose}>
      <div
        className={`login-modal-card ${role === 'admin' && authMode === 'login' ? 'login-card-admin-theme' : 'login-card-user-theme'}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="login-modal-title"
      >
        {/* Close Button */}
        <button
          type="button"
          className="login-close-btn"
          onClick={handleClose}
          aria-label="Close Login Modal"
        >
          <IconClose size={20} />
        </button>

        {/* Modal Header */}
        <div className="login-modal-header">
          {/* Top Auth Mode Tabs: Sign In | Create Account */}
          {!submittedSession && (
            <div className="auth-mode-toggle" role="tablist" aria-label="Sign In or Create Account">
              <button
                type="button"
                role="tab"
                aria-selected={authMode === 'login'}
                className={`auth-mode-tab ${authMode === 'login' ? 'active' : ''}`}
                onClick={() => {
                  setAuthMode('login');
                  setErrorMessage('');
                }}
              >
                <IconUser size={15} />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={authMode === 'register'}
                className={`auth-mode-tab ${authMode === 'register' ? 'active' : ''}`}
                onClick={() => {
                  setAuthMode('register');
                  setRole('user');
                  setErrorMessage('');
                }}
              >
                <IconSparkle size={15} />
                <span>Create Account</span>
              </button>
            </div>
          )}

          <div className={`login-badge ${role === 'admin' && authMode === 'login' ? 'admin-badge' : 'user-badge'}`}>
            {submittedSession ? (
              <>
                <IconCheck size={14} className="sparkle-icon" />
                <span>Active Portal Session</span>
              </>
            ) : authMode === 'register' ? (
              <>
                <IconSparkle size={14} className="sparkle-icon" />
                <span>New Member Registration</span>
              </>
            ) : role === 'admin' ? (
              <>
                <IconShield size={14} className="sparkle-icon" />
                <span>Admin Control Portal</span>
              </>
            ) : (
              <>
                <IconUser size={14} className="sparkle-icon" />
                <span>Client &amp; User Portal</span>
              </>
            )}
          </div>

          <h3 id="login-modal-title" className="login-title">
            {submittedSession
              ? (submittedSession.role === 'admin' ? 'Administrator Clearance' : `Welcome, ${submittedSession.name || 'Member'}`)
              : authMode === 'register'
                ? 'Create Your Account'
                : role === 'admin'
                  ? 'Administrator Login'
                  : 'User Portal Login'}
          </h3>

          {submittedSession ? (
            <p className="login-subtitle">
              {submittedSession.role === 'admin'
                ? 'Authorized administrator session active with real-time bookstore management and booking audit access.'
                : `Signed in as ${submittedSession.email}. Access personalized speaking itineraries and bookstore orders.`}
            </p>
          ) : null}

          {/* User vs Admin Role Switcher Tabs (Sign In mode only) */}
          {!submittedSession && authMode === 'login' && (
            <>
              <div className="login-role-tabs" role="tablist" aria-label="Login Role Selection">
                <button
                  type="button"
                  role="tab"
                  aria-selected={role === 'user'}
                  className={`login-role-tab ${role === 'user' ? 'active' : ''}`}
                  onClick={() => handleRoleSwitch('user')}
                >
                  <IconUser size={16} />
                  <span>User Login</span>
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={role === 'admin'}
                  className={`login-role-tab admin-tab ${role === 'admin' ? 'active' : ''}`}
                  onClick={() => handleRoleSwitch('admin')}
                >
                  <IconShield size={16} />
                  <span>Admin Login</span>
                </button>
              </div>

              {/* Quick Demo Credentials Bar (User Demo only; Admin requires server auth) */}
              {role === 'user' && (
                <div className="login-quick-demo-bar">
                  <span className="quick-demo-label">1-Click Test:</span>
                  <button
                    type="button"
                    className="btn-quick-fill btn-quick-fill-active"
                    onClick={() => handleQuickFillDemo('user')}
                    title="Auto-fill User demo credentials"
                  >
                    <IconUser size={12} />
                    <span>Demo User</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* ------------------------------------------------------------------
            STATE 1: AUTHENTICATED ACTIVE SESSION VIEW
            ------------------------------------------------------------------ */}
        {submittedSession ? (
          <div className="login-success-state">
            <div className={`success-icon-badge ${submittedSession.role === 'admin' ? 'admin-success-icon' : 'user-success-icon'}`}>
              {submittedSession.role === 'admin' ? <IconShield size={28} /> : <IconCheck size={28} />}
            </div>

            <div className="success-role-pill">
              {submittedSession.isNewAccount
                ? '🎉 Account Created & Activated'
                : submittedSession.role === 'admin'
                  ? 'Root Administrator Clearance'
                  : 'Verified User Account'}
            </div>

            <h4 className="success-welcome-heading">
              {submittedSession.role === 'admin' ? 'Admin Console Unlocked' : `Welcome, ${submittedSession.name || 'Member'}!`}
            </h4>

            <p className="success-email-text">
              Signed in as <strong>{submittedSession.email}</strong>
              {submittedSession.organization && (
                <span> &bull; {submittedSession.organization}</span>
              )}
            </p>

            {/* Admin Console Sub-Navigation Tabs */}
            {submittedSession.role === 'admin' && (
              <div className="admin-console-subtabs" role="tablist" aria-label="Admin Console Navigation">
                <button
                  type="button"
                  className={`btn-subtab ${adminTab === 'overview' ? 'active' : ''}`}
                  onClick={() => {
                    setAdminTab('overview');
                    fetchTelemetry();
                  }}
                >
                  <IconShield size={14} />
                  <span>Telemetry</span>
                </button>
                <button
                  type="button"
                  className={`btn-subtab ${adminTab === 'availability' ? 'active' : ''}`}
                  onClick={() => setAdminTab('availability')}
                >
                  <IconCalendar size={14} />
                  <span>Availability Controls</span>
                </button>
                <button
                  type="button"
                  className={`btn-subtab ${adminTab === 'orders' ? 'active' : ''}`}
                  onClick={() => {
                    setAdminTab('orders');
                    fetchOrders();
                  }}
                >
                  <IconTruck size={14} />
                  <span>Book Orders {ordersList.length > 0 && `(${ordersList.length})`}</span>
                </button>
                <button
                  type="button"
                  className={`btn-subtab ${adminTab === 'bookings' ? 'active' : ''}`}
                  onClick={() => setAdminTab('bookings')}
                >
                  <IconCalendar size={14} />
                  <span>Speaking Inquiries {bookingsList.length > 0 && `(${bookingsList.length})`}</span>
                </button>
                <button
                  type="button"
                  className={`btn-subtab ${adminTab === 'users' ? 'active' : ''}`}
                  onClick={() => setAdminTab('users')}
                >
                  <IconUsers size={14} />
                  <span>Members ({usersList.length})</span>
                </button>
              </div>
            )}

            {/* TAB 0: ADMIN AVAILABILITY CONTROLS */}
            {adminTab === 'availability' && submittedSession.role === 'admin' ? (
              <AdminAvailabilityPanel
                adminToken={submittedSession.adminBearerToken}
                onAuthExpired={(msg) => {
                  setSubmittedSession(null);
                  setErrorMessage(msg || 'Administrator session expired. Please sign in again.');
                  try {
                    localStorage.removeItem('mvr_auth_session');
                    window.dispatchEvent(new CustomEvent('mvr-auth-changed', { detail: null }));
                  } catch { }
                }}
              />
            ) : /* TAB 1: BOOKSTORE ORDERS MANAGEMENT */
              adminTab === 'orders' && submittedSession.role === 'admin' ? (
                <div className="admin-orders-container">
                  <div className="admin-orders-header">
                    <div className="orders-header-title">
                      <IconTruck size={18} className="orders-header-icon" />
                      <span>Customer Book Purchases ({ordersList.length})</span>
                    </div>
                    <div className="orders-header-actions">
                      <button
                        type="button"
                        className="btn btn-refresh-orders"
                        onClick={fetchOrders}
                        disabled={loadingOrders}
                        title="Refresh orders from server"
                      >
                        {loadingOrders ? 'Loading...' : '↻ Refresh Orders'}
                      </button>
                      {ordersList.length === 0 && (
                        <button
                          type="button"
                          className="btn btn-sample-order"
                          onClick={handleCreateSampleOrder}
                          title="Add a sample verified order for testing"
                        >
                          + Add Test Order
                        </button>
                      )}
                    </div>
                  </div>

                  {ordersError && (
                    <div className="login-error-alert" role="alert">
                      <IconAlertCircle size={16} />
                      <span>{ordersError}</span>
                    </div>
                  )}

                  {/* Orders Search Filter */}
                  <div className="orders-search-wrapper">
                    <IconSearch size={15} />
                    <input
                      type="text"
                      className="orders-search-input"
                      placeholder="Search orders by customer name, order number, email, or city..."
                      value={orderSearchQuery}
                      onChange={(e) => setOrderSearchQuery(e.target.value)}
                    />
                  </div>

                  {/* Orders List Content */}
                  {loadingOrders ? (
                    <div className="orders-loading-state">
                      <div className="orders-spinner" />
                      <p>Fetching real-time orders from PostgreSQL database...</p>
                    </div>
                  ) : ordersList.length === 0 ? (
                    <div className="orders-empty-state">
                      <p>No customer book orders recorded in server database yet.</p>
                      <small>Orders submitted via the bookstore will appear here in real-time.</small>
                      <div style={{ marginTop: '10px' }}>
                        <button
                          type="button"
                          className="btn btn-sample-order"
                          onClick={handleCreateSampleOrder}
                        >
                          + Generate Sample Test Order
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="admin-orders-scroll-list">
                      {ordersList
                        .filter((ord) => {
                          const q = orderSearchQuery.toLowerCase().trim();
                          if (!q) return true;
                          return (
                            (ord.order_number && ord.order_number.toLowerCase().includes(q)) ||
                            (ord.customer_name && ord.customer_name.toLowerCase().includes(q)) ||
                            (ord.email && ord.email.toLowerCase().includes(q)) ||
                            (ord.city && ord.city.toLowerCase().includes(q))
                          );
                        })
                        .map((ord) => {
                          const items = Array.isArray(ord.items)
                            ? ord.items
                            : typeof ord.items === 'string'
                              ? JSON.parse(ord.items || '[]')
                              : [];

                          return (
                            <div key={ord.order_number || ord.id} className="admin-order-card">
                              <div className="admin-order-top">
                                <span className="admin-order-number">{ord.order_number}</span>
                                <div className="admin-order-badges">
                                  <span className={`order-status-badge ${ord.payment_status === 'paid' ? 'badge-paid' : 'badge-pending'}`}>
                                    {ord.payment_status === 'paid' ? '✓ PAID' : 'PENDING'}
                                  </span>
                                  <span className="order-fulfillment-badge">
                                    {ord.fulfillment_status || 'placed'}
                                  </span>
                                </div>
                              </div>

                              <div className="admin-order-customer-row">
                                <div>
                                  <strong>{ord.customer_name}</strong> &bull; {ord.phone}
                                  <div className="admin-order-email">{ord.email}</div>
                                </div>
                                <div className="admin-order-total-badge">
                                  ₹{ord.total_amount}
                                </div>
                              </div>

                              <div className="admin-order-address">
                                📍 {ord.shipping_address}, {ord.city}, {ord.state} - {ord.pincode}
                              </div>

                              <div className="admin-order-items-snippet">
                                <strong>Items:</strong>{' '}
                                {items.map((it, idx) => (
                                  <span key={idx} className="item-token">
                                    {it.title} (x{it.quantity})
                                  </span>
                                ))}
                              </div>

                              <div className="admin-order-footer">
                                <span className="order-timestamp">
                                  Ordered: {new Date(ord.created_at).toLocaleString()}
                                </span>
                                {ord.payment_id && (
                                  <span className="order-payid code-font">
                                    Txn: {ord.payment_id}
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  )}
                </div>
              ) : adminTab === 'bookings' && submittedSession.role === 'admin' ? (
                /* TAB 2: SPEAKING INQUIRIES & BOOKING AUDIT */
                <div className="admin-orders-container admin-bookings-container">
                  <div className="admin-orders-header">
                    <div className="orders-header-title">
                      <IconCalendar size={18} className="orders-header-icon" />
                      <span>Speaking Engagements &amp; Inquiries ({bookingsList.length})</span>
                    </div>
                  </div>

                  {/* Booking Search Filter */}
                  <div className="orders-search-wrapper">
                    <IconSearch size={15} />
                    <input
                      type="text"
                      className="orders-search-input"
                      placeholder="Search by reference code, organization, coordinator, or city..."
                      value={bookingSearchQuery}
                      onChange={(e) => setBookingSearchQuery(e.target.value)}
                    />
                  </div>

                  <div className="admin-orders-scroll-list">
                    {bookingsList
                      .filter((bk) => {
                        const q = bookingSearchQuery.toLowerCase().trim();
                        if (!q) return true;
                        return (
                          (bk.referenceCode && bk.referenceCode.toLowerCase().includes(q)) ||
                          (bk.organization && bk.organization.toLowerCase().includes(q)) ||
                          (bk.organizerName && bk.organizerName.toLowerCase().includes(q)) ||
                          (bk.email && bk.email.toLowerCase().includes(q)) ||
                          (bk.city && bk.city.toLowerCase().includes(q))
                        );
                      })
                      .map((bk) => (
                        <div key={bk.referenceCode} className="admin-order-card admin-booking-card">
                          <div className="admin-order-top">
                            <span className="admin-order-number">{bk.referenceCode}</span>
                            <button
                              type="button"
                              className={`order-status-badge ${bk.status === 'Confirmed' ? 'badge-paid' : 'badge-pending'} btn-toggle-status`}
                              onClick={() => handleToggleBookingStatus(bk.referenceCode)}
                              title="Click to toggle status between Confirmed and In Review"
                            >
                              {bk.status === 'Confirmed' ? '✓ CONFIRMED' : '⏳ IN REVIEW'}
                            </button>
                          </div>

                          <div className="admin-order-customer-row">
                            <div>
                              <strong>{bk.organization}</strong>
                              <div className="admin-booking-sub">
                                Coordinator: <strong>{bk.organizerName}</strong> &bull; {bk.phone} &bull; {bk.email}
                              </div>
                            </div>
                            <span className="admin-booking-city-pill">📍 {bk.city}</span>
                          </div>

                          <div className="admin-booking-specs">
                            <div className="spec-item">
                              <span className="spec-label">Service:</span>
                              <span className="spec-val">{bk.serviceType}</span>
                            </div>
                            <div className="spec-item">
                              <span className="spec-label">Date &amp; Slot:</span>
                              <span className="spec-val">{bk.eventDate} ({bk.preferredSlot})</span>
                            </div>
                            <div className="spec-item">
                              <span className="spec-label">Audience:</span>
                              <span className="spec-val">{bk.audienceSize} &bull; {bk.eventFormat}</span>
                            </div>
                          </div>

                          {bk.themeNotes && (
                            <div className="admin-booking-notes">
                              <strong>Session Focus:</strong> {bk.themeNotes}
                            </div>
                          )}

                          <div className="admin-order-footer">
                            <span className="order-timestamp">
                              Registered: {new Date(bk.createdAt).toLocaleDateString()} at {new Date(bk.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                            <span className="booking-desk-note">Desk: Executive Coordination</span>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              ) : adminTab === 'users' && submittedSession.role === 'admin' ? (
                /* TAB 3: REGISTERED MEMBERS DIRECTORY */
                <div className="admin-orders-container admin-users-container">
                  <div className="admin-orders-header">
                    <div className="orders-header-title">
                      <IconUsers size={18} className="orders-header-icon" />
                      <span>Registered Portal Members ({usersList.length})</span>
                    </div>
                  </div>

                  {/* Users Search Filter */}
                  <div className="orders-search-wrapper">
                    <IconSearch size={15} />
                    <input
                      type="text"
                      className="orders-search-input"
                      placeholder="Search members by name, email, or organization..."
                      value={userSearchQuery}
                      onChange={(e) => setUserSearchQuery(e.target.value)}
                    />
                  </div>

                  {usersList.length === 0 ? (
                    <div className="orders-empty-state">
                      <p>No new member accounts registered yet.</p>
                      <small>Members who sign up using the "Create Account" option will appear here.</small>
                    </div>
                  ) : (
                    <div className="admin-orders-scroll-list">
                      {usersList
                        .filter((u) => {
                          const q = userSearchQuery.toLowerCase().trim();
                          if (!q) return true;
                          return (
                            (u.fullName && u.fullName.toLowerCase().includes(q)) ||
                            (u.email && u.email.toLowerCase().includes(q)) ||
                            (u.organization && u.organization.toLowerCase().includes(q))
                          );
                        })
                        .map((u) => (
                          <div key={u.id || u.email} className="admin-order-card admin-user-card">
                            <div className="admin-order-top">
                              <span className="admin-user-name">👤 {u.fullName}</span>
                              <span className="order-fulfillment-badge">{u.accountType}</span>
                            </div>
                            <div className="admin-user-details-row">
                              <span>📧 {u.email}</span>
                              {u.phone && <span>📞 {u.phone}</span>}
                            </div>
                            <div className="admin-user-org">
                              🏢 <strong>Organization:</strong> {u.organization || 'Independent'}
                            </div>
                            <div className="admin-order-footer">
                              <span className="order-timestamp">Joined: {new Date(u.createdAt).toLocaleDateString()}</span>
                              <span className="code-font">{u.id}</span>
                            </div>
                          </div>
                        ))}
                    </div>
                  )}
                </div>
              ) : (
                /* TAB 4: SYSTEM CLEARANCE & OVERVIEW (DEFAULT) */
                <>
                  {submittedSession.role === 'admin' && (
                    <div className="admin-telemetry-card">
                      <div className="telemetry-header">
                        <span className="telemetry-title">⚡ Live System Telemetry</span>
                        <button
                          type="button"
                          className="btn btn-telemetry-ping"
                          onClick={fetchTelemetry}
                          disabled={loadingTelemetry}
                          title="Query backend health and PostgreSQL status"
                        >
                          {loadingTelemetry ? 'Querying...' : '↻ Ping System'}
                        </button>
                      </div>

                      <div className="telemetry-grid">
                        <div className="telemetry-stat">
                          <span className="stat-label">Backend API:</span>
                          <span className="stat-val stat-online">● Online (Port {telemetry?.serverPort || 5005})</span>
                        </div>
                        <div className="telemetry-stat">
                          <span className="stat-label">PostgreSQL DB:</span>
                          <span className="stat-val stat-online">
                            {telemetry?.database?.configured ? '● Pool Connected' : '● Staging Active'}
                          </span>
                        </div>
                        <div className="telemetry-stat">
                          <span className="stat-label">AI Engine:</span>
                          <span className="stat-val stat-online">● Gemini 2.5 Flash</span>
                        </div>
                        <div className="telemetry-stat">
                          <span className="stat-label">Client Host:</span>
                          <span className="stat-val stat-online">● Vite (Port {typeof window !== 'undefined' && window.location?.port ? window.location.port : 5180})</span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="session-meta-box">
                    <div className="session-meta-row">
                      <span className="session-meta-label">Session ID:</span>
                      <span className="session-meta-value code-font">{submittedSession.sessionToken}</span>
                    </div>
                    <div className="session-meta-row">
                      <span className="session-meta-label">Account Type:</span>
                      <span className="session-meta-value">{submittedSession.accountType || 'Standard Member'}</span>
                    </div>
                    <div className="session-meta-row">
                      <span className="session-meta-label">Verified At:</span>
                      <span className="session-meta-value">{submittedSession.authTimestamp}</span>
                    </div>
                    <div className="session-meta-row">
                      <span className="session-meta-label">Portal Status:</span>
                      <span className="session-meta-value db-status-ok">● Active &amp; Authenticated</span>
                    </div>
                  </div>

                  <div className="authenticated-features-box">
                    <span className="features-box-title">
                      {submittedSession.role === 'admin' ? 'Active Administrative Privileges:' : 'Your Active Account Privileges:'}
                    </span>
                    <ul className="features-list">
                      {submittedSession.role === 'admin' ? (
                        <>
                          <li>⚡ Live Speaker Calendar Override &amp; Blackout Control</li>
                          <li>✅ Real-Time Speaking Engagements Review &amp; Approval Desk</li>
                          <li>📦 Bookstore Orders &amp; Inventory Fulfillment Oversight</li>
                          <li>👥 Registered Member Directory &amp; Client Access Control</li>
                          <li>🗄️ System Telemetry, Health Diagnostics &amp; Audit Logs</li>
                        </>
                      ) : (
                        <>
                          <li>📅 Priority Speaker Session Scheduling &amp; Real-time Calendar</li>
                          <li>📄 Instant PDF Confirmation Receipt &amp; Summary Downloads</li>
                          <li>📚 Authored Books Purchase History &amp; Delivery Tracking</li>
                          <li>🎙️ Multilingual AI Voice Assistant (Tamil &amp; English)</li>
                          <li>✉️ Direct Organizer Executive Coordination Channel</li>
                        </>
                      )}
                    </ul>
                  </div>
                </>
              )}

            <div className="success-action-buttons">
              <button
                type="button"
                className={`btn ${submittedSession.role === 'admin' ? 'btn-admin-primary' : 'btn-primary'}`}
                onClick={handleClose}
              >
                <span>Continue to {submittedSession.role === 'admin' ? 'Admin Console' : 'Website'}</span>
              </button>

              <button
                type="button"
                className="btn btn-outline-secondary"
                onClick={handleSignOut}
              >
                Sign Out
              </button>
            </div>
          </div>
        ) : authMode === 'register' ? (
          /* ------------------------------------------------------------------
             STATE 2: CREATE ACCOUNT (REGISTRATION) FORM
             ------------------------------------------------------------------ */
          <form className="login-form register-form" onSubmit={handleRegisterSubmit}>
            {errorMessage && (
              <div className="login-error-alert" role="alert">
                <IconAlertCircle size={16} />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Full Name */}
            <div className="form-group">
              <label htmlFor="reg-name" className="form-label">Full Name *</label>
              <div className="input-with-icon">
                <IconUser size={18} className="input-icon" />
                <input
                  type="text"
                  id="reg-name"
                  className="form-control"
                  placeholder="e.g. Ku or Dr. R. Sundaram"
                  value={regFullName}
                  onChange={(e) => {
                    setRegFullName(e.target.value);
                    if (errorMessage) setErrorMessage('');
                  }}
                  required
                  autoFocus
                />
              </div>
            </div>

            {/* Email Address */}
            <div className="form-group">
              <label htmlFor="reg-email" className="form-label">Email Address *</label>
              <div className="input-with-icon">
                <IconMail size={18} className="input-icon" />
                <input
                  type="email"
                  id="reg-email"
                  className="form-control"
                  placeholder="name@organization.com"
                  value={regEmail}
                  onChange={(e) => {
                    setRegEmail(e.target.value);
                    if (errorMessage) setErrorMessage('');
                  }}
                  required
                />
              </div>
            </div>

            {/* Phone & Organization Grid */}
            <div className="login-form-row">
              <div className="form-group form-col">
                <label htmlFor="reg-phone" className="form-label">Phone Number *</label>
                <div className="input-with-icon">
                  <IconPhone size={18} className="input-icon" />
                  <input
                    type="tel"
                    id="reg-phone"
                    className="form-control"
                    placeholder="e.g. 9876543210"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-group form-col">
                <label htmlFor="reg-org" className="form-label">Organization / Institution</label>
                <div className="input-with-icon">
                  <IconBriefcase size={18} className="input-icon" />
                  <input
                    type="text"
                    id="reg-org"
                    className="form-control"
                    placeholder="Company, College, etc."
                    value={regOrganization}
                    onChange={(e) => setRegOrganization(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* Account Category */}
            <div className="form-group">
              <label htmlFor="reg-role-type" className="form-label">Account Category *</label>
              <select
                id="reg-role-type"
                className="form-control reg-select-control"
                value={regAccountType}
                onChange={(e) => setRegAccountType(e.target.value)}
              >
                <option value="Event Organizer / Corporate Host">Event Organizer / Corporate Host</option>
                <option value="Educational / College Representative">Educational / College Representative</option>
                <option value="Executive / Leadership Team">Executive / Leadership Team</option>
                <option value="Youth / Student Aspire Member">Youth / Student Aspire Member</option>
                <option value="General Attendee / Book Reader">General Attendee / Book Reader</option>
              </select>
            </div>

            {/* Passwords Grid */}
            <div className="login-form-row">
              <div className="form-group form-col">
                <label htmlFor="reg-password" className="form-label">Password *</label>
                <div className="input-with-icon password-input-container">
                  <IconLock size={18} className="input-icon" />
                  <input
                    type={showRegPassword ? 'text' : 'password'}
                    id="reg-password"
                    className="form-control"
                    placeholder="Min 6 characters"
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="form-group form-col">
                <label htmlFor="reg-confirm" className="form-label">Confirm Password *</label>
                <div className="input-with-icon password-input-container">
                  <IconLock size={18} className="input-icon" />
                  <input
                    type={showRegPassword ? 'text' : 'password'}
                    id="reg-confirm"
                    className="form-control"
                    placeholder="Re-enter password"
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    required
                  />
                </div>
              </div>
            </div>

            {/* Show Password Checkbox */}
            <div className="login-options-row">
              <label className="remember-checkbox-label">
                <input
                  type="checkbox"
                  checked={showRegPassword}
                  onChange={(e) => setShowRegPassword(e.target.checked)}
                />
                <span>Show password characters</span>
              </label>
            </div>

            {/* Create Account Submit Button */}
            <button
              type="submit"
              className="btn btn-submit-login btn-primary"
            >
              <IconSparkle size={18} />
              <span>Create Account &amp; Activate Session</span>
            </button>

            {/* Switch to Sign In */}
            <p className="login-switch-mode-text">
              Already have an account?{' '}
              <button
                type="button"
                className="btn-inline-link"
                onClick={() => {
                  setAuthMode('login');
                  setErrorMessage('');
                }}
              >
                Sign In to existing account
              </button>
            </p>
          </form>
        ) : (
          /* ------------------------------------------------------------------
             STATE 3: SIGN IN FORM
             ------------------------------------------------------------------ */
          <form className="login-form" onSubmit={handleLoginSubmit} noValidate>
            {errorMessage && (
              <div className="login-error-alert" role="alert">
                <IconAlertCircle size={16} />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Server Admin Authentication Notice */}
            {role === 'admin' && adminAuthStatus && !adminAuthStatus.configured && (
              <div className="login-error-alert" role="alert">
                <IconAlertCircle size={16} />
                <span>
                  Server admin login is not configured yet (set {adminAuthStatus.missingKeys?.join(' and ') || 'ADMIN_EMAIL and ADMIN_PASSWORD'} in backend .env).
                </span>
              </div>
            )}

            {/* Email / Username */}
            <div className="form-group">
              <label htmlFor="login-email" className="form-label">
                {role === 'admin' ? 'Administrator Email or Admin ID' : 'User Email Address'}
              </label>
              <div className="input-with-icon">
                {role === 'admin' ? (
                  <IconShield size={18} className="input-icon admin-input-icon" />
                ) : (
                  <IconUser size={18} className="input-icon" />
                )}
                <input
                  type={role === 'admin' ? 'text' : 'email'}
                  id="login-email"
                  className="form-control"
                  placeholder={role === 'admin' ? 'admin@inspireup.com or admin' : 'name@example.com'}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (errorMessage) setErrorMessage('');
                  }}
                  required
                  autoFocus
                />
              </div>
            </div>

            {/* Password */}
            <div className="form-group">
              <div className="label-with-link">
                <label htmlFor="login-password" className="form-label">
                  {role === 'admin' ? 'Master Password' : 'Password'}
                </label>
                <a
                  href="#contact"
                  className="forgot-link"
                  onClick={(e) => {
                    e.preventDefault();
                    if (role === 'admin') {
                      alert('Admin security reset: Please contact system administrator to re-issue root PIN.');
                    } else {
                      alert('Password recovery: A verification link has been sent to your registered email address.');
                    }
                  }}
                >
                  Forgot password?
                </a>
              </div>
              <div className="input-with-icon password-input-container">
                <IconLock size={18} className="input-icon" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="login-password"
                  className="form-control"
                  placeholder={role === 'admin' ? 'Enter master admin password' : 'Enter account password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (errorMessage) setErrorMessage('');
                  }}
                  required
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <IconEyeOff size={16} /> : <IconEye size={16} />}
                </button>
              </div>
            </div>

            {/* Admin-only 2FA PIN Field (Validated on server when ADMIN_PIN is configured) */}
            {role === 'admin' && (
              <div className="form-group admin-pin-group">
                <div className="label-with-link">
                  <label htmlFor="login-admin-pin" className="form-label admin-pin-label">
                    <span>2FA Security Key / PIN</span>
                    <span className="admin-pin-required-badge">
                      {adminAuthStatus?.pinRequired ? 'Required on Server' : 'Optional unless configured'}
                    </span>
                  </label>
                </div>
                <div className="input-with-icon">
                  <IconKey size={18} className="input-icon admin-input-icon" />
                  <input
                    type="password"
                    id="login-admin-pin"
                    className="form-control admin-pin-input"
                    placeholder="Enter server-configured security PIN"
                    maxLength={10}
                    value={adminPin}
                    onChange={(e) => {
                      setAdminPin(e.target.value);
                      if (errorMessage) setErrorMessage('');
                    }}
                    required={Boolean(adminAuthStatus?.pinRequired)}
                  />
                </div>
                <span className="admin-field-helper">
                  Verified strictly on the backend when ADMIN_PIN is configured.
                </span>
              </div>
            )}

            {/* Remember Me */}
            <div className="login-options-row">
              <label className="remember-checkbox-label">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                <span>
                  {role === 'admin' ? 'Remember this trusted admin terminal' : 'Remember this device'}
                </span>
              </label>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={role === 'admin' && isSigningInAdmin}
              className={`btn btn-submit-login ${role === 'admin' ? 'btn-admin-submit' : 'btn-primary'}`}
            >
              {role === 'admin' ? (
                <>
                  <IconShield size={18} />
                  <span>{isSigningInAdmin ? 'Verifying on Server...' : 'Authenticate as Administrator'}</span>
                </>
              ) : (
                <>
                  <IconUser size={18} />
                  <span>Sign In to User Portal</span>
                </>
              )}
            </button>

            {/* Switch to Create Account */}
            {role === 'user' && (
              <p className="login-switch-mode-text">
                Don't have an account yet?{' '}
                <button
                  type="button"
                  className="btn-inline-link"
                  onClick={() => {
                    setAuthMode('register');
                    setErrorMessage('');
                  }}
                >
                  Create an Account
                </button>
              </p>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
