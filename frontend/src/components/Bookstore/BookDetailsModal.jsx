import React, { useState, useEffect } from 'react';
import { BookCover } from './BookCover';
import { IconClose, IconCheck, IconShield, IconTruck, IconSparkle } from '../Icons';

export const BookDetailsModal = ({
  book,
  isOpen,
  onClose,
  onAddToCart,
  onBuyNow
}) => {
  const [quantity, setQuantity] = useState(1);
  const [addedAnimation, setAddedAnimation] = useState(false);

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

  if (!isOpen || !book) return null;

  const handleAdd = () => {
    onAddToCart(book, quantity);
    setAddedAnimation(true);
    setTimeout(() => setAddedAnimation(false), 1800);
  };

  const handleBuy = () => {
    onBuyNow(book, quantity);
  };

  const discountPercent = Math.round(((book.mrp - book.price) / book.mrp) * 100);

  return (
    <div className="book-modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="book-modal-card" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="book-modal-close-btn"
          onClick={onClose}
          aria-label="Close Book Details"
        >
          <IconClose size={20} />
        </button>

        <div className="book-modal-layout">
          {/* Left Column: 3D Book Presentation */}
          <div className="book-modal-visual">
            <BookCover
              id={book.id}
              title={book.title}
              category={book.category}
              badge={book.badge}
              format={book.format}
              coverImage={book.cover_image}
              width={260}
              height={380}
            />
            <div className="book-modal-guarantees">
              <div className="guarantee-item">
                <IconShield size={16} className="guarantee-icon" />
                <span>100% Genuine Author Edition</span>
              </div>
              <div className="guarantee-item">
                <IconTruck size={16} className="guarantee-icon" />
                <span>Verified Doorstep Delivery</span>
              </div>
            </div>
          </div>

          {/* Right Column: Book Synopsis & Actions */}
          <div className="book-modal-info">
            <div className="book-modal-header">
              <div className="book-category-pill">{book.category}</div>
              <h2 className="book-modal-title">{book.title}</h2>
              {book.title_tamil && (
                <div className="book-modal-tamil-title">{book.title_tamil}</div>
              )}
              <div className="book-author-line">
                <span>By </span>
                <strong>{book.author}</strong>
              </div>
            </div>

            {/* Pricing Box */}
            <div className="book-modal-pricing-box">
              <div className="price-tag-row">
                <span className="price-current">₹{book.price}</span>
                <span className="price-mrp">₹{book.mrp}</span>
                <span className="price-discount-badge">{discountPercent}% OFF</span>
              </div>
              <div className="stock-status-row">
                <span className={`stock-indicator ${book.stock_quantity < 20 ? 'stock-low' : 'stock-available'}`}>
                  ● {book.stock_quantity < 20 ? `Limited Stock (${book.stock_quantity} remaining)` : `In Stock (${book.stock_quantity} available)`}
                </span>
                <span className="tax-notice">Taxes Included • Free Delivery over ₹500</span>
              </div>
            </div>

            {/* Book Meta Grid */}
            <div className="book-specs-grid">
              <div className="spec-card">
                <span className="spec-label">Format</span>
                <span className="spec-value">{book.format || 'Hardcover'}</span>
              </div>
              <div className="spec-card">
                <span className="spec-label">Pages</span>
                <span className="spec-value">{book.pages || 240} Pages</span>
              </div>
              <div className="spec-card">
                <span className="spec-label">Language</span>
                <span className="spec-value">{book.language || 'English'}</span>
              </div>
              <div className="spec-card">
                <span className="spec-label">ISBN</span>
                <span className="spec-value">{book.isbn || 'Verified Edition'}</span>
              </div>
            </div>

            {/* Description & Full Synopsis */}
            <div className="book-modal-synopsis">
              <h3 className="synopsis-title">{book.items_included ? 'About This Combo Bundle' : 'About This Masterwork'}</h3>
              <p className="synopsis-text">{book.full_synopsis || book.description}</p>
            </div>

            {/* Included Books for Combos */}
            {book.items_included && Array.isArray(book.items_included) && (
              <div className="combo-modal-included-box">
                <h4 className="combo-modal-included-title">📚 Books Included in this Combo:</h4>
                <ul className="combo-modal-included-list">
                  {book.items_included.map((title, idx) => (
                    <li key={idx} className="combo-modal-included-item">
                      <IconCheck size={14} className="combo-check-icon" />
                      <span>{title}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Quantity Selector & Action Buttons */}
            <div className="book-modal-actions-bar">
              <div className="quantity-control-wrapper">
                <span className="qty-label">Quantity:</span>
                <div className="quantity-picker">
                  <button
                    type="button"
                    className="qty-btn"
                    disabled={quantity <= 1}
                    onClick={() => setQuantity(Math.max(1, quantity - 1))}
                    aria-label="Decrease quantity"
                  >
                    -
                  </button>
                  <span className="qty-display">{quantity}</span>
                  <button
                    type="button"
                    className="qty-btn"
                    disabled={quantity >= Math.min(20, book.stock_quantity)}
                    onClick={() => setQuantity(Math.min(book.stock_quantity, quantity + 1))}
                    aria-label="Increase quantity"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="cta-buttons-row">
                <button
                  type="button"
                  className={`btn btn-add-cart ${addedAnimation ? 'btn-added' : ''}`}
                  onClick={handleAdd}
                  disabled={book.stock_quantity <= 0}
                >
                  {addedAnimation ? (
                    <>
                      <IconCheck size={18} />
                      <span>Added to Cart!</span>
                    </>
                  ) : (
                    <>
                      <IconSparkle size={18} />
                      <span>Add to Cart (₹{book.price * quantity})</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  className="btn btn-buy-now"
                  onClick={handleBuy}
                  disabled={book.stock_quantity <= 0}
                >
                  Buy Now
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
