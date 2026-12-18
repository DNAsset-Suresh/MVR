import React, { useState, useEffect, useCallback } from 'react';
import { BookCover } from './BookCover';
import {
  IconClose,
  IconCheck,
  IconLock,
  IconShield,
  IconTruck,
  IconAlertCircle
} from '../Icons';

const API_BASE_URL = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL)
  ? import.meta.env.VITE_API_URL
  : 'http://localhost:5005';

const INDIAN_STATES = [
  'Tamil Nadu',
  'Karnataka',
  'Kerala',
  'Andhra Pradesh',
  'Telangana',
  'Maharashtra',
  'Delhi',
  'Gujarat',
  'West Bengal',
  'Rajasthan',
  'Uttar Pradesh',
  'Madhya Pradesh',
  'Punjab',
  'Haryana',
  'Bihar',
  'Odisha',
  'Assam',
  'Puducherry',
  'Other'
];

export const CheckoutModal = ({
  isOpen,
  onClose,
  cartItems = [],
  onOrderSuccess
}) => {
  // Step: 'details' | 'payment' | 'confirmation'
  const [step, setStep] = useState('details');

  // Customer Form Data
  const [formData, setFormData] = useState({
    customerName: '',
    email: '',
    phone: '',
    shippingAddress: '',
    city: 'Chennai',
    state: 'Tamil Nadu',
    pincode: '',
    deliveryNotes: ''
  });

  const [formErrors, setFormErrors] = useState({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [serverCalculation, setServerCalculation] = useState(null);
  const [calcLoading, setCalcLoading] = useState(false);
  const [confirmedOrder, setConfirmedOrder] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);

  // Generate session idempotency key for this checkout attempt
  const [idempotencyKey] = useState(
    () => `idemp-order-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
  );

  useEffect(() => {
    if (!isOpen) {
      document.body.style.overflow = '';
      return;
    }

    document.body.style.overflow = 'hidden';

    if (cartItems.length === 0) return;

    let isMounted = true;
    const runCalculation = async () => {
      setCalcLoading(true);
      setErrorMessage(null);
      try {
        const payload = {
          items: cartItems.map((it) => ({
            bookId: it.id,
            quantity: it.quantity
          }))
        };

        const res = await fetch(`${API_BASE_URL}/api/orders/calculate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        const data = await res.json();
        if (isMounted) {
          if (res.ok && data.success) {
            setServerCalculation(data);
          } else {
            setErrorMessage(data.error || 'Could not recalculate order prices with server.');
          }
        }
      } catch (err) {
        console.warn('[Checkout Price Calculation Error]:', err.message);
        if (isMounted) {
          const subtotal = cartItems.reduce((acc, it) => acc + it.price * it.quantity, 0);
          const shipping = subtotal >= 500 ? 0 : 50;
          setServerCalculation({
            subtotal,
            shipping,
            tax: 0,
            total: subtotal + shipping,
            verifiedItems: cartItems
          });
        }
      } finally {
        if (isMounted) {
          setCalcLoading(false);
        }
      }
    };

    runCalculation();

    return () => {
      isMounted = false;
      document.body.style.overflow = '';
    };
  }, [isOpen, cartItems]);


  const handleClose = useCallback(() => {
    setStep('details');
    setFormErrors({});
    setErrorMessage(null);
    setConfirmedOrder(null);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleClose]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (formErrors[name]) {
      setFormErrors((prev) => ({ ...prev, [name]: null }));
    }
  };

  const validateForm = () => {
    const errors = {};
    if (!formData.customerName.trim() || formData.customerName.trim().length < 2) {
      errors.customerName = 'Please enter your full name (at least 2 characters).';
    }
    if (!formData.email.trim() || !/^\S+@\S+\.\S+$/.test(formData.email.trim())) {
      errors.email = 'Please enter a valid email address for order confirmation.';
    }
    if (!formData.phone.trim() || !/^[0-9+()-\s]{10,15}$/.test(formData.phone.trim())) {
      errors.phone = 'Please enter a valid 10-digit mobile number for delivery tracking.';
    }
    if (!formData.shippingAddress.trim() || formData.shippingAddress.trim().length < 5) {
      errors.shippingAddress = 'Please enter complete delivery street address (Flat/Door No, Street).';
    }
    if (!formData.city.trim()) {
      errors.city = 'Please enter your city.';
    }
    if (!formData.state.trim()) {
      errors.state = 'Please select your state.';
    }
    if (!formData.pincode.trim() || !/^\d{6}$/.test(formData.pincode.trim())) {
      errors.pincode = 'Please enter a valid 6-digit PIN code.';
    }

    setFormErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Step 1: Submit Details & Proceed to Payment
  const handleProceedToPayment = (e) => {
    e.preventDefault();
    if (!validateForm()) return;
    setStep('payment');
  };

  // Step 2: Finalize Payment with Server Verification
  const handleFinalizePayment = async () => {
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      // 1. Create Pending Order on Server
      const orderPayload = {
        customerName: formData.customerName.trim(),
        email: formData.email.trim(),
        phone: formData.phone.trim(),
        shippingAddress: formData.shippingAddress.trim(),
        city: formData.city.trim(),
        state: formData.state.trim(),
        pincode: formData.pincode.trim(),
        deliveryNotes: formData.deliveryNotes.trim(),
        items: cartItems.map((it) => ({
          bookId: it.id,
          quantity: it.quantity
        })),
        idempotencyKey
      };

      const createRes = await fetch(`${API_BASE_URL}/api/orders/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey
        },
        body: JSON.stringify(orderPayload)
      });

      const orderData = await createRes.json();
      if (!createRes.ok || !orderData.success) {
        throw new Error(orderData.error || 'Failed to initialize order on server.');
      }

      // 2. Server-side Payment Verification
      const verifyPayload = {
        orderNumber: orderData.orderNumber,
        testConfirmation: true,
        paymentId: `pay_test_${Date.now()}`
      };

      const verifyRes = await fetch(`${API_BASE_URL}/api/orders/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(verifyPayload)
      });

      const verifyData = await verifyRes.json();
      if (!verifyRes.ok || !verifyData.success) {
        throw new Error(verifyData.error || 'Payment verification failed on server.');
      }

      // 3. Success -> Show Receipt
      setConfirmedOrder(verifyData);
      setStep('confirmation');
      if (onOrderSuccess) {
        onOrderSuccess(verifyData);
      }
    } catch (err) {
      console.error('[Checkout Error]:', err.message);
      setErrorMessage(err.message || 'Payment processing error. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const totalPayable = serverCalculation?.total || cartItems.reduce((acc, it) => acc + it.price * it.quantity, 0) + 50;

  return (
    <div className="checkout-modal-overlay" onClick={handleClose} role="dialog" aria-modal="true">
      <div className="checkout-modal-card" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="checkout-modal-header">
          <div className="checkout-title-wrap">
            <h2 className="checkout-title">
              {step === 'confirmation' ? 'Order Confirmed!' : 'Secure Online Checkout'}
            </h2>
            <div className="checkout-steps-indicator">
              <span className={`step-dot ${step === 'details' ? 'active' : 'done'}`}>1. Delivery</span>
              <span className="step-arrow">→</span>
              <span className={`step-dot ${step === 'payment' ? 'active' : step === 'confirmation' ? 'done' : ''}`}>2. Payment</span>
              <span className="step-arrow">→</span>
              <span className={`step-dot ${step === 'confirmation' ? 'active' : ''}`}>3. Receipt</span>
            </div>
          </div>
          <button
            type="button"
            className="checkout-close-btn"
            onClick={handleClose}
            aria-label="Close Checkout"
          >
            <IconClose size={22} />
          </button>
        </div>

        {/* Global Error Banner */}
        {errorMessage && (
          <div className="checkout-error-banner" role="alert">
            <IconAlertCircle size={18} />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* STEP 1: Delivery & Customer Details */}
        {step === 'details' && (
          <form onSubmit={handleProceedToPayment} className="checkout-body-layout">
            <div className="checkout-form-column">
              <h3 className="section-subtitle">Customer & Delivery Information</h3>

              <div className="form-group-row">
                <div className="form-field">
                  <label htmlFor="customerName" className="form-label">Full Name *</label>
                  <input
                    id="customerName"
                    name="customerName"
                    type="text"
                    required
                    placeholder="e.g. S. Ramanathan"
                    className={`form-input ${formErrors.customerName ? 'input-error' : ''}`}
                    value={formData.customerName}
                    onChange={handleInputChange}
                  />
                  {formErrors.customerName && <span className="field-error">{formErrors.customerName}</span>}
                </div>

                <div className="form-field">
                  <label htmlFor="phone" className="form-label">Mobile Phone Number *</label>
                  <input
                    id="phone"
                    name="phone"
                    type="tel"
                    required
                    placeholder="+91 98765 43210"
                    className={`form-input ${formErrors.phone ? 'input-error' : ''}`}
                    value={formData.phone}
                    onChange={handleInputChange}
                  />
                  {formErrors.phone && <span className="field-error">{formErrors.phone}</span>}
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="email" className="form-label">Email Address (for Receipt & Tracking) *</label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  required
                  placeholder="name@example.com"
                  className={`form-input ${formErrors.email ? 'input-error' : ''}`}
                  value={formData.email}
                  onChange={handleInputChange}
                />
                {formErrors.email && <span className="field-error">{formErrors.email}</span>}
              </div>

              <div className="form-field">
                <label htmlFor="shippingAddress" className="form-label">Delivery Street Address *</label>
                <textarea
                  id="shippingAddress"
                  name="shippingAddress"
                  rows={2}
                  required
                  placeholder="Flat / Door No, Apartment name, Street, Landmark"
                  className={`form-input form-textarea ${formErrors.shippingAddress ? 'input-error' : ''}`}
                  value={formData.shippingAddress}
                  onChange={handleInputChange}
                />
                {formErrors.shippingAddress && <span className="field-error">{formErrors.shippingAddress}</span>}
              </div>

              <div className="form-group-trio">
                <div className="form-field">
                  <label htmlFor="city" className="form-label">City *</label>
                  <input
                    id="city"
                    name="city"
                    type="text"
                    required
                    placeholder="Chennai"
                    className={`form-input ${formErrors.city ? 'input-error' : ''}`}
                    value={formData.city}
                    onChange={handleInputChange}
                  />
                  {formErrors.city && <span className="field-error">{formErrors.city}</span>}
                </div>

                <div className="form-field">
                  <label htmlFor="state" className="form-label">State *</label>
                  <select
                    id="state"
                    name="state"
                    className="form-input form-select"
                    value={formData.state}
                    onChange={handleInputChange}
                  >
                    {INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="pincode" className="form-label">PIN Code *</label>
                  <input
                    id="pincode"
                    name="pincode"
                    type="text"
                    maxLength={6}
                    required
                    placeholder="600001"
                    className={`form-input ${formErrors.pincode ? 'input-error' : ''}`}
                    value={formData.pincode}
                    onChange={handleInputChange}
                  />
                  {formErrors.pincode && <span className="field-error">{formErrors.pincode}</span>}
                </div>
              </div>

              <div className="form-field">
                <label htmlFor="deliveryNotes" className="form-label">Delivery Instructions (Optional)</label>
                <input
                  id="deliveryNotes"
                  name="deliveryNotes"
                  type="text"
                  placeholder="e.g. Leave with security desk, call on arrival"
                  className="form-input"
                  value={formData.deliveryNotes}
                  onChange={handleInputChange}
                />
              </div>

              <div className="form-submit-row">
                <button
                  type="submit"
                  className="btn btn-mvr-primary btn-checkout-action"
                  disabled={calcLoading}
                >
                  <IconLock size={16} />
                  <span>Continue to Payment (₹{totalPayable})</span>
                </button>
              </div>
            </div>

            {/* Right Column: Order Summary Preview */}
            <div className="checkout-summary-column">
              <h3 className="section-subtitle">Order Summary</h3>

              <div className="checkout-items-mini-list">
                {cartItems.map((it) => (
                  <div key={it.id} className="checkout-item-mini">
                    <BookCover id={it.id} title={it.title} category={it.category} coverImage={it.cover_image} width={42} height={60} />
                    <div className="mini-details">
                      <div className="mini-title">{it.title}</div>
                      <div className="mini-meta">Qty: {it.quantity} × ₹{it.price}</div>
                    </div>
                    <div className="mini-price">₹{it.price * it.quantity}</div>
                  </div>
                ))}
              </div>

              <div className="checkout-price-card">
                <div className="price-line">
                  <span>Subtotal</span>
                  <span>₹{serverCalculation?.subtotal ?? cartItems.reduce((acc, it) => acc + it.price * it.quantity, 0)}</span>
                </div>
                <div className="price-line">
                  <span>Delivery Charge</span>
                  <span>{serverCalculation?.shipping === 0 ? 'FREE' : `₹${serverCalculation?.shipping ?? 50}`}</span>
                </div>
                <div className="price-line">
                  <span>GST / Tax</span>
                  <span>₹0 (Books Exempt)</span>
                </div>
                <div className="price-line line-total">
                  <span>Total Payable</span>
                  <span className="total-gold">₹{totalPayable}</span>
                </div>
              </div>

              <div className="checkout-trust-box">
                <div className="trust-item">
                  <IconShield size={16} />
                  <span>100% Genuine MVR Author Copies</span>
                </div>
                <div className="trust-item">
                  <IconTruck size={16} />
                  <span>Doorstep Delivery in 3-5 Days</span>
                </div>
                <div className="trust-item">
                  <IconLock size={16} />
                  <span>256-Bit SSL Encrypted Payment</span>
                </div>
              </div>
            </div>
          </form>
        )}

        {/* STEP 2: Payment Confirmation & Gateway Review */}
        {step === 'payment' && (
          <div className="checkout-payment-step">
            <div className="payment-review-card">
              <h3 className="payment-heading">Confirm & Pay</h3>
              <p className="payment-subheading">
                Please review your order details before authorizing payment.
              </p>

              <div className="review-boxes-grid">
                <div className="review-box">
                  <span className="box-title">Deliver To:</span>
                  <p className="box-content">
                    <strong>{formData.customerName}</strong><br />
                    {formData.shippingAddress}<br />
                    {formData.city}, {formData.state} - {formData.pincode}<br />
                    Phone: {formData.phone}<br />
                    Email: {formData.email}
                  </p>
                  <button
                    type="button"
                    className="btn-edit-details"
                    onClick={() => setStep('details')}
                  >
                    Edit Address
                  </button>
                </div>

                <div className="review-box">
                  <span className="box-title">Payment Architecture:</span>
                  <div className="gateway-pill">
                    <span className="gateway-badge">Razorpay UPI & Cards</span>
                    <span className="gateway-desc">Secure Payment Gateway</span>
                  </div>
                  <p className="gateway-note">
                    Supports UPI (GPay, PhonePe, Paytm), Credit/Debit Cards, and NetBanking across Indian banks.
                  </p>
                  <div className="sandbox-notice-box">
                    <IconShield size={16} />
                    <span>
                      Developer Environment: Secure Test Verification Active. Live gateway keys required in production environment (.env).
                    </span>
                  </div>
                </div>
              </div>

              <div className="payment-amount-highlight">
                <span>Final Payable Amount:</span>
                <span className="highlight-price">₹{totalPayable}</span>
              </div>

              <div className="payment-actions-row">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setStep('details')}
                  disabled={isSubmitting}
                >
                  ← Back to Details
                </button>

                <button
                  type="button"
                  className="btn btn-pay-now-action"
                  onClick={handleFinalizePayment}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <span className="spinner-border" />
                      <span>Verifying Payment with Server...</span>
                    </>
                  ) : (
                    <>
                      <IconLock size={18} />
                      <span>Authorize & Pay ₹{totalPayable}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: Order Confirmation & Official Receipt */}
        {step === 'confirmation' && confirmedOrder && (
          <div className="checkout-confirmation-step">
            <div className="confirmation-card">
              <div className="confirmation-celebrate-icon">
                <IconCheck size={40} className="check-icon-large" />
              </div>

              <h3 className="confirm-title">Payment Verified & Order Confirmed!</h3>
              <p className="confirm-subtitle">
                Thank you, <strong>{confirmedOrder.customerName}</strong>. Your official MVR book order has been received and scheduled for dispatch.
              </p>

              <div className="receipt-box" id="mvr-printable-receipt">
                <div className="receipt-header">
                  <div className="receipt-brand">
                    <span className="receipt-logo">MVR INSPIREUP</span>
                    <span className="receipt-doc">Official Purchase Receipt</span>
                  </div>
                  <div className="receipt-order-no">
                    <span>Order No:</span>
                    <strong>{confirmedOrder.orderNumber}</strong>
                  </div>
                </div>

                <div className="receipt-grid">
                  <div className="receipt-col">
                    <span className="col-label">Customer Details</span>
                    <p className="col-val">
                      {confirmedOrder.customerName}<br />
                      {confirmedOrder.customerEmail}
                    </p>
                  </div>
                  <div className="receipt-col">
                    <span className="col-label">Shipping Destination</span>
                    <p className="col-val">
                      {confirmedOrder.shippingAddress?.address}<br />
                      {confirmedOrder.shippingAddress?.city}, {confirmedOrder.shippingAddress?.state} - {confirmedOrder.shippingAddress?.pincode}
                    </p>
                  </div>
                  <div className="receipt-col">
                    <span className="col-label">Payment ID & Status</span>
                    <p className="col-val">
                      <span className="status-paid-pill">PAID</span><br />
                      <small>{confirmedOrder.paymentId}</small>
                    </p>
                  </div>
                  <div className="receipt-col">
                    <span className="col-label">Estimated Delivery</span>
                    <p className="col-val">
                      <strong>3 - 5 Business Days</strong><br />
                      <small>Doorstep tracking dispatched via SMS</small>
                    </p>
                  </div>
                </div>

                <div className="receipt-items-table">
                  <div className="table-header-row">
                    <span>Item</span>
                    <span>Qty</span>
                    <span>Price</span>
                  </div>
                  {confirmedOrder.items?.map((it, idx) => (
                    <div key={idx} className="table-body-row">
                      <span>{it.title}</span>
                      <span>{it.quantity}</span>
                      <span>₹{it.subtotal || it.unitPrice * it.quantity}</span>
                    </div>
                  ))}
                  <div className="table-total-row">
                    <span>Total Paid</span>
                    <span>₹{confirmedOrder.totalAmount}</span>
                  </div>
                </div>
              </div>

              <div className="confirm-actions-row">
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => window.print()}
                >
                  Print / Save Receipt
                </button>

                <button
                  type="button"
                  className="btn btn-mvr-primary"
                  onClick={handleClose}
                >
                  <span>Continue Exploring MVR</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
