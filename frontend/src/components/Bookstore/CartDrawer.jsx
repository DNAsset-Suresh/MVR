import React, { useEffect } from 'react';
import { BookCover } from './BookCover';
import { IconClose, IconTrash, IconLock, IconTruck, IconArrowRight } from '../Icons';

export const CartDrawer = ({
  isOpen,
  onClose,
  cartItems = [],
  onUpdateQuantity,
  onRemoveItem,
  onProceedToCheckout
}) => {
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const totalItemsCount = cartItems.reduce((acc, it) => acc + it.quantity, 0);
  const subtotal = cartItems.reduce((acc, it) => acc + it.price * it.quantity, 0);
  const hasFreeShippingCombo = cartItems.some((it) => it.id && it.id.startsWith('combo-'));
  const shipping = subtotal >= 500 || subtotal === 0 || hasFreeShippingCombo ? 0 : 50;
  const total = subtotal + shipping;
  const freeShippingThreshold = 500;
  const amountToFreeShipping = hasFreeShippingCombo ? 0 : Math.max(0, freeShippingThreshold - subtotal);
  const freeShippingPercent = hasFreeShippingCombo ? 100 : Math.min(100, Math.round((subtotal / freeShippingThreshold) * 100));

  return (
    <div className="cart-drawer-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className="cart-drawer-panel" onClick={(e) => e.stopPropagation()}>
        {/* Drawer Header */}
        <div className="cart-drawer-header">
          <div className="cart-drawer-title-group">
            <h2 className="cart-drawer-title">Shopping Cart</h2>
            <span className="cart-item-count-badge">
              {totalItemsCount} {totalItemsCount === 1 ? 'item' : 'items'}
            </span>
          </div>
          <button
            type="button"
            className="cart-close-btn"
            onClick={onClose}
            aria-label="Close Shopping Cart"
          >
            <IconClose size={22} />
          </button>
        </div>

        {/* Free Shipping Progress Indicator */}
        {cartItems.length > 0 && (
          <div className="cart-shipping-banner">
            <div className="shipping-banner-text">
              <IconTruck size={16} className="shipping-icon" />
              {amountToFreeShipping > 0 ? (
                <span>
                  Add <strong>₹{amountToFreeShipping}</strong> more to unlock <strong>FREE Doorstep Delivery</strong>!
                </span>
              ) : (
                <span className="free-shipping-unlocked">
                  🎉 Congratulations! You have unlocked <strong>FREE Delivery</strong> across India!
                </span>
              )}
            </div>
            <div className="shipping-progress-bar">
              <div
                className="shipping-progress-fill"
                style={{ width: `${freeShippingPercent}%` }}
              />
            </div>
          </div>
        )}

        {/* Cart Items List */}
        <div className="cart-drawer-body">
          {cartItems.length === 0 ? (
            <div className="cart-empty-state">
              <div className="cart-empty-icon" aria-hidden="true">📚</div>
              <h3 className="cart-empty-title">Your Cart is Empty</h3>
              <p className="cart-empty-description">
                Explore MVR's authored works on leadership, youth motivation, and transformative public speaking.
              </p>
              <button
                type="button"
                className="btn btn-mvr-primary"
                onClick={onClose}
              >
                <span>Explore Books Catalogue</span>
              </button>
            </div>
          ) : (
            <div className="cart-items-list">
              {cartItems.map((item) => (
                <div key={item.id} className="cart-item-card">
                  <div className="cart-item-cover">
                    <BookCover
                      id={item.id}
                      title={item.title}
                      category={item.category}
                      coverImage={item.cover_image}
                      width={64}
                      height={92}
                    />
                  </div>

                  <div className="cart-item-details">
                    <div className="cart-item-top">
                      <span className="cart-item-category">{item.category}</span>
                      <h4 className="cart-item-title">{item.title}</h4>
                      <span className="cart-item-author">{item.author}</span>
                    </div>

                    <div className="cart-item-bottom">
                      <div className="cart-quantity-selector">
                        <button
                          type="button"
                          className="cart-qty-btn"
                          onClick={() => onUpdateQuantity(item.id, item.quantity - 1)}
                          disabled={item.quantity <= 1}
                          aria-label={`Decrease quantity of ${item.title}`}
                        >
                          -
                        </button>
                        <span className="cart-qty-num">{item.quantity}</span>
                        <button
                          type="button"
                          className="cart-qty-btn"
                          onClick={() => onUpdateQuantity(item.id, item.quantity + 1)}
                          disabled={item.quantity >= (item.stock_quantity || 20)}
                          aria-label={`Increase quantity of ${item.title}`}
                        >
                          +
                        </button>
                      </div>

                      <div className="cart-item-price-block">
                        <span className="cart-item-subtotal">₹{item.price * item.quantity}</span>
                        {item.quantity > 1 && (
                          <span className="cart-item-unit">₹{item.price} each</span>
                        )}
                      </div>

                      <button
                        type="button"
                        className="cart-item-remove-btn"
                        onClick={() => onRemoveItem(item.id)}
                        aria-label={`Remove ${item.title} from cart`}
                        title="Remove book"
                      >
                        <IconTrash size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Drawer Footer / Price Breakdown */}
        {cartItems.length > 0 && (
          <div className="cart-drawer-footer">
            <div className="cart-summary-breakdown">
              <div className="summary-row">
                <span>Subtotal ({totalItemsCount} items)</span>
                <span className="summary-val">₹{subtotal}</span>
              </div>
              <div className="summary-row">
                <span>Doorstep Delivery</span>
                <span className="summary-val">
                  {shipping === 0 ? (
                    <span className="shipping-free-tag">FREE</span>
                  ) : (
                    `₹${shipping}`
                  )}
                </span>
              </div>
              <div className="summary-row">
                <span>GST / Taxes</span>
                <span className="summary-val tax-exempt-tag">₹0 (GST Exempt)</span>
              </div>
              <div className="summary-row summary-total-row">
                <span>Final Payable Amount</span>
                <span className="summary-total-val">₹{total}</span>
              </div>
            </div>

            <div className="cart-footer-actions">
              <button
                type="button"
                className="btn btn-checkout-proceed"
                onClick={onProceedToCheckout}
              >
                <IconLock size={18} />
                <span>Proceed to Secure Checkout (₹{total})</span>
                <IconArrowRight size={18} />
              </button>

              <button
                type="button"
                className="btn btn-continue-shopping"
                onClick={onClose}
              >
                Continue Shopping
              </button>
            </div>

            <div className="cart-security-badge">
              <IconLock size={14} />
              <span>256-Bit SSL Encrypted Checkout • Verified Doorstep Delivery</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
