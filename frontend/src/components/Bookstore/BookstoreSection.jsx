import React, { useState, useEffect, useMemo } from 'react';
import { BookCover } from './BookCover';
import { BookDetailsModal } from './BookDetailsModal';
import { CartDrawer } from './CartDrawer';
import { CheckoutModal } from './CheckoutModal';
import {
  IconSearch,
  IconClose,
  IconCheck,
  IconSparkle
} from '../Icons';
import './Bookstore.css';

const API_BASE_URL = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL)
  ? import.meta.env.VITE_API_URL
  : 'http://localhost:5005';

// Fallback verified catalogue in case backend is loading
const INITIAL_BOOKS = [
  {
    id: 'architecture-of-mindset',
    title: 'விழுமுன் எழுமின் (Vizhumun Ezhumin)',
    title_tamil: 'விழுமுன் எழுமின்',
    author: 'தமிழ் இளவல் மதுரை இராமகிருஷ்ணன் (MVR)',
    category: 'Leadership & Mindset',
    price: 320,
    mrp: 380,
    stock_quantity: 45,
    description: 'எதிர்மறை எண்ணங்களைத் தவிர்த்து, நேர்மறைச் சிந்தனையை ஊக்குவித்து, நம் இலக்குகளை அடைய நம்பிக்கையூட்டும் உளவியல் கட்டுரைகள்.',
    full_synopsis: 'எதிர்மறை எண்ணங்களைத் தவிர்த்து, நேர்மறைச் சிந்தனையை ஊக்குவித்து, நம் இலக்குகளை அடைய நம்பிக்கையூட்டும் உளவியல் கட்டுரைகள். தமிழ் இளவல் மதுரை இராமகிருஷ்ணன் அவர்களின் தன்னம்பிக்கை நூல். 180 பக்கங்கள் கொண்ட இந்த நூல் வாசகர்களுக்கு மகத்தான வாழ்வியல் வழிகாட்டியாக விளங்குகிறது. Delivery included across India.',
    format: 'Paperback Edition (180 Pages)',
    pages: 180,
    language: 'Tamil',
    badge: null,
    isbn: '978-81-954001-1-4',
    cover_image: '/book-vizhumun-ezhumin.jpg',
    order_contact: '9751815145'
  },
  {
    id: 'igniting-the-spark',
    title: 'ஒரு நிமிடக்கதை (Oru Nimidakkathai)',
    title_tamil: 'ஒரு நிமிடக்கதை',
    author: 'மதுரை V. இராமகிருஷ்ணன் (MVR)',
    category: 'Youth & Education',
    price: 250,
    mrp: 300,
    stock_quantity: 60,
    description: 'வாழ்க்கைக்கு தேவையான 100 தன்னம்பிக்கை கதைகள். முல்லை பதிப்பகம் வெளியீடு.',
    full_synopsis: 'வாழ்க்கைக்கு தேவையான 100 தன்னம்பிக்கை கதைகள். மதுரை V. இராமகிருஷ்ணன் அவர்களின் எழுத்தில் முல்லை பதிப்பகம் வெளியீடு. 112 பக்கங்கள் கொண்ட இந்நூல் ஒவ்வொரு நிமிடத்திலும் மனித மனத்திற்கு புதிய நம்பிக்கையையும் தைரியத்தையும் பாய்ச்சுகிறது. Delivery included across India.',
    format: 'Paperback Edition (112 Pages)',
    pages: 112,
    language: 'Tamil',
    badge: null,
    isbn: '978-81-954001-2-1',
    cover_image: '/book-oru-nimidakkathai.jpg',
    order_contact: '9751815145'
  },
  {
    id: 'art-of-transformative-speech',
    title: 'ஒரு நிமிடக் கவிதை (Oru Nimidak Kavithai)',
    title_tamil: 'ஒரு நிமிடக் கவிதை',
    author: 'கவிஞர் மதுரை வெ. இராமகிருஷ்ணன் (MVR)',
    category: 'Public Speaking',
    price: 250,
    mrp: 300,
    stock_quantity: 18,
    description: 'வாழ்க்கைக்கு தேவையான 100 தன்னம்பிக்கை கவிதைகள். முல்லை பதிப்பகம் வெளியீடு.',
    full_synopsis: 'வாழ்க்கைக்கு தேவையான 100 தன்னம்பிக்கை கவிதைகள். கவிஞர் மதுரை வெ. இராமகிருஷ்ணன் அவர்களின் முல்லை பதிப்பகம் வெளியீடு. 119 பக்கங்கள் கொண்ட எளிய, இனிமையான மற்றும் சக்திவாய்ந்த கவிதைகளின் தொகுப்பு. Delivery included across India.',
    format: 'Paperback Edition (119 Pages)',
    pages: 119,
    language: 'Tamil',
    badge: null,
    isbn: '978-81-954001-3-8',
    cover_image: '/book-oru-nimidak-kavithai.jpg',
    order_contact: '9751815145'
  },
  {
    id: 'inspire-empower-transform',
    title: 'ஒரு நிமிடக் கதை — பாகம் 1 (Oru Nimidak Kathai - Part 1)',
    title_tamil: 'ஒரு நிமிடக் கதை — பாகம் 1',
    author: 'தமிழ் இளவல் மதுரை இராமகிருஷ்ணன் (MVR)',
    category: 'Personal Transformation',
    price: 250,
    mrp: 300,
    stock_quantity: 40,
    description: 'வாழ்க்கைக்கு தேவையான 100 தன்னம்பிக்கை கதைகள். இந்த புத்தகம் உங்கள் வாழ்க்கையை மாற்ற உதவும், வாழ்க்கையில் முன்னேறுவதற்கு பயன்படும். முல்லை பதிப்பகம் வெளியீடு.',
    full_synopsis: 'வாழ்க்கைக்கு தேவையான 100 தன்னம்பிக்கை கதைகள் (பாகம் 1). தமிழ் இளவல் மதுரை இராமகிருஷ்ணன் அவர்களின் எழுத்தில் முல்லை பதிப்பகம் வெளியீடு. இந்நூல் மனித மனத்திற்கு புதிய நம்பிக்கையையும் தைரியத்தையும் பாய்ச்சுகிறது. 250 Including Delivery.',
    format: 'Paperback Edition (100 கதைகள்)',
    pages: 120,
    language: 'Tamil',
    badge: null,
    isbn: '978-81-954001-4-5',
    cover_image: '/book-oru-nimidakkathai-part1.jpg',
    order_contact: '9751815145'
  },
  {
    id: 'resilience-in-the-storm',
    title: 'ஒரு நிமிடக் கதை — பாகம் 2 (Oru Nimidak Kathai - Part 2)',
    title_tamil: 'ஒரு நிமிடக் கதை — பாகம் 2',
    author: 'தமிழ் இளவல் மதுரை இராமகிருஷ்ணன் (MVR)',
    category: 'Personal Resilience',
    price: 250,
    mrp: 300,
    stock_quantity: 50,
    description: 'வாழ்க்கைக்கு தேவையான 100 தன்னம்பிக்கை கதைகள். அறிவு, சிந்தனை, ஒழுக்கம், வெற்றி, வெளிச்சம் தரும் வாழ்வியல் கட்டுரைகள். முல்லை பதிப்பகம் வெளியீடு.',
    full_synopsis: 'வாழ்க்கைக்கு தேவையான 100 தன்னம்பிக்கை கதைகள் (பாகம் 2). தமிழ் இளவல் மதுரை இராமகிருஷ்ணன் அவர்களின் எழுத்தில் முல்லை பதிப்பகம் வெளியீடு. இந்நூல் ஒவ்வொரு நாளும் புத்துணர்ச்சியையும் உத்வேகத்தையும் தருகிறது. ₹250 Including Delivery.',
    format: 'Paperback Edition (100 கதைகள்)',
    pages: 125,
    language: 'Tamil',
    badge: null,
    isbn: '978-81-954001-5-2',
    cover_image: '/book-oru-nimidakkathai-part2.jpg',
    order_contact: '9751815145'
  },
  {
    id: 'executive-synergy',
    title: 'காத்திருங்கள் காதலிப்போம் (Kaathirungal Kaadhalipom)',
    title_tamil: 'காத்திருங்கள் காதலிப்போம்',
    author: 'தமிழ் இளவல் மதுரை இராமகிருஷ்ணன் (MVR)',
    category: 'Corporate Leadership',
    price: 250,
    mrp: 300,
    stock_quantity: 35,
    description: 'காதலித்தவர்கள், காதலிப்பவர்கள், காதலை கொண்டிருப்பவர்களுக்கு காவிய கதைகள். 194 பக்கங்கள் கொண்ட வாழ்வியல் படைப்பு.',
    full_synopsis: 'காதலித்தவர்கள், காதலிப்பவர்கள், காதலை கொண்டிருப்பவர்களுக்கு காவிய கதைகள். தமிழ் இளவல் மதுரை இராமகிருஷ்ணன் அவர்களின் 194 பக்கங்கள் கொண்ட அருமையான படைப்பு. Rs 250 Including Delivery.',
    format: 'Paperback Edition (194 Pages)',
    pages: 194,
    language: 'Tamil',
    badge: null,
    isbn: '978-81-954001-6-9',
    cover_image: '/book-kaathirungal-kaadhalipom.jpg',
    order_contact: '9751815145'
  }
];

// Official Verified Combo Offer Bundles by Madurai V Ramakrishnan (MVR)
const INITIAL_COMBOS = [
  {
    id: 'combo-mvr-classic-trio',
    title: 'முப்பெரும் கிளாசிக் காம்போ (ஒரு நிமிடக்கதை + ஒரு நிமிடக் கதை பாகம் 2 + விழுமுன் எழுமின்)',
    title_tamil: 'தன்னம்பிக்கையூட்டும் கதைகள், கவிதைகள் மற்றும் கட்டுரைகள்',
    author: 'தமிழ் இளவல் மதுரை இராமகிருஷ்ணன் (MVR)',
    category: 'Combo Offers',
    price: 600,
    mrp: 820,
    savings: 220,
    stock_quantity: 30,
    popular: false,
    description: 'தன்னம்பிக்கையூட்டும் கதைகள், கவிதைகள் மற்றும் கட்டுரைகள் அடங்கிய முப்பெரும் சிறப்பு காம்போ தொகுப்பு. 600/- Including Delivery.',
    full_synopsis: 'ஒரு நிமிடக்கதை (Classic Edition), ஒரு நிமிடக் கதை பாகம் 2 மற்றும் 180 பக்கங்கள் கொண்ட விழுமுன் எழுமின் ஆகிய 3 தன்னம்பிக்கை நூல்களின் பிரத்யேக காம்போ தொகுப்பு. ₹600 Only Including Delivery across India.',
    format: '3 Bestselling Books Set (412 Pages)',
    pages: 412,
    language: 'Tamil',
    badge: 'Classic Edition Combo',
    cover_image: '/combo-offer-classic-trio.jpg',
    poster_image: '/combo-offer-classic-trio.jpg',
    book_covers: ['/combo-offer-classic-trio.jpg'],
    items_included: [
      'ஒரு நிமிடக்கதை (Classic Edition - 100 கதைகள்)',
      'ஒரு நிமிடக் கதை — பாகம் 2 (100 கதைகள்)',
      'விழுமுன் எழுமின் (180 பக்கங்கள் வாழ்வியல் வழிகாட்டி)'
    ],
    delivery: '600/- Including Delivery Across India',
    order_contact: '9751815145'
  },
  {
    id: 'combo-mvr-signature-trio',
    title: 'முப்பெரும் சாதனை தொகுப்பு (ஒரு நிமிடக் கதை பாகம் 1 & 2 + விழுமுன் எழுமின்)',
    title_tamil: 'தன்னம்பிக்கையூட்டும் கதைகள், கவிதைகள் மற்றும் கட்டுரைகள்',
    author: 'தமிழ் இளவல் மதுரை இராமகிருஷ்ணன் (MVR)',
    category: 'Combo Offers',
    price: 600,
    mrp: 820,
    savings: 220,
    stock_quantity: 35,
    popular: true,
    description: 'தன்னம்பிக்கையூட்டும் கதைகள், கவிதைகள் மற்றும் கட்டுரைகள் அடங்கிய முப்பெரும் சிறப்பு காம்போ தொகுப்பு. 600/- Including Delivery.',
    full_synopsis: 'ஒரு நிமிடக் கதை பாகம் 1, ஒரு நிமிடக் கதை பாகம் 2 மற்றும் 180 பக்கங்கள் கொண்ட விழுமுன் எழுமின் ஆகிய 3 தன்னம்பிக்கை நூல்களின் அதிகாரப்பூர்வ காம்போ தொகுப்பு. ₹600 Only Including Delivery across India.',
    format: '3 Bestselling Books Set (412 Pages)',
    pages: 412,
    language: 'Tamil',
    badge: 'Signature Edition Combo',
    cover_image: '/combo-offer-poster.jpg',
    poster_image: '/combo-offer-poster.jpg',
    book_covers: ['/combo-offer-poster.jpg'],
    items_included: [
      'ஒரு நிமிடக் கதை — பாகம் 1 (100 வாழ்வியல் தன்னம்பிக்கை கதைகள்)',
      'ஒரு நிமிடக் கதை — பாகம் 2 (100 வாழ்வியல் தன்னம்பிக்கை கதைகள்)',
      'விழுமுன் எழுமின் (180 பக்கங்கள் வாழ்வியல் வழிகாட்டி)'
    ],
    delivery: '600/- Including Delivery Across India',
    order_contact: '9751815145'
  }
];

const CATEGORIES = [
  'All Books',
  'Leadership & Mindset',
  'Youth & Education',
  'Public Speaking',
  'Personal Transformation',
  'Corporate Leadership'
];

export const BookstoreSection = () => {
  const [books, setBooks] = useState(INITIAL_BOOKS);
  const [combos, setCombos] = useState(INITIAL_COMBOS);
  const [loading, setLoading] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('All Books');
  const [searchQuery, setSearchQuery] = useState('');

  // Cart State (stored in localStorage for persistence)
  const [cartItems, setCartItems] = useState(() => {
    try {
      const saved = localStorage.getItem('mvr_cart');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Modal States
  const [selectedBook, setSelectedBook] = useState(null);
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [checkoutModalOpen, setCheckoutModalOpen] = useState(false);

  // Per-item local quantities for inline grid controls
  const [itemQuantities, setItemQuantities] = useState({});
  const [toastMessage, setToastMessage] = useState(null);

  // Sync cart to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('mvr_cart', JSON.stringify(cartItems));
      // Notify navbar or other components
      window.dispatchEvent(new CustomEvent('mvr_cart_updated', { detail: { count: cartItems.length } }));
    } catch (e) {
      console.warn('Cart storage error:', e);
    }
  }, [cartItems]);

  // Fetch verified books and combos from backend on mount
  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const [booksRes, combosRes] = await Promise.allSettled([
          fetch(`${API_BASE_URL}/api/books`),
          fetch(`${API_BASE_URL}/api/combos`)
        ]);

        if (booksRes.status === 'fulfilled' && booksRes.value.ok) {
          const data = await booksRes.value.json();
          if (data.success && Array.isArray(data.books) && data.books.length > 0) {
            setBooks(data.books);
          }
        }

        if (combosRes.status === 'fulfilled' && combosRes.value.ok) {
          const comboData = await combosRes.value.json();
          if (comboData.success && Array.isArray(comboData.combos) && comboData.combos.length > 0) {
            setCombos(comboData.combos);
          }
        }
      } catch (err) {
        console.warn('Backend books/combos load deferred, using verified cache:', err.message);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  // Toast feedback helper
  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  // Cart operations
  const addToCart = (book, qty = 1) => {
    setCartItems((prev) => {
      const existing = prev.find((it) => it.id === book.id);
      if (existing) {
        const newQty = Math.min(book.stock_quantity || 20, existing.quantity + qty);
        return prev.map((it) => (it.id === book.id ? { ...it, quantity: newQty } : it));
      }
      return [...prev, { ...book, quantity: qty }];
    });
    showToast(`Added "${book.title.slice(0, 26)}..." to cart!`);
  };

  // Listen to Jarvis Voice Assistant custom events
  useEffect(() => {
    const handleOpenCart = () => setCartDrawerOpen(true);
    const handleOpenCheckout = () => setCheckoutModalOpen(true);
    const handleAddBook = (e) => {
      const bookId = e?.detail?.bookId;
      if (bookId) {
        const found = books.find((b) => b.id === bookId);
        if (found) addToCart(found, 1);
      }
    };

    window.addEventListener('mvr_open_cart', handleOpenCart);
    window.addEventListener('mvr_open_checkout', handleOpenCheckout);
    window.addEventListener('mvr_add_book', handleAddBook);

    return () => {
      window.removeEventListener('mvr_open_cart', handleOpenCart);
      window.removeEventListener('mvr_open_checkout', handleOpenCheckout);
      window.removeEventListener('mvr_add_book', handleAddBook);
    };
  }, [books]);

  const updateQuantity = (bookId, newQty) => {
    if (newQty <= 0) {
      removeFromCart(bookId);
      return;
    }
    setCartItems((prev) =>
      prev.map((it) => (it.id === bookId ? { ...it, quantity: newQty } : it))
    );
  };

  const removeFromCart = (bookId) => {
    setCartItems((prev) => prev.filter((it) => it.id !== bookId));
    showToast('Item removed from cart.');
  };

  const handleBuyNow = (book, qty = 1) => {
    addToCart(book, qty);
    setDetailsModalOpen(false);
    setCartDrawerOpen(false);
    setCheckoutModalOpen(true);
  };

  const handleOrderSuccess = () => {
    setCartItems([]);
    showToast('Order confirmed! Receipt generated.');
  };

  // Filtered books
  const filteredBooks = useMemo(() => {
    return books.filter((b) => {
      const matchesCat =
        selectedCategory === 'All Books' ||
        b.category.toLowerCase().includes(selectedCategory.toLowerCase());

      const q = searchQuery.trim().toLowerCase();
      const matchesQuery =
        !q ||
        b.title.toLowerCase().includes(q) ||
        (b.title_tamil && b.title_tamil.toLowerCase().includes(q)) ||
        b.description.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q);

      return matchesCat && matchesQuery;
    });
  }, [books, selectedCategory, searchQuery]);

  const isMarquee = filteredBooks.length > 1;

  const renderBookCard = (book, isClone = false) => {
    const currentQty = itemQuantities[book.id] || 1;
    const discountPercent = Math.round(((book.mrp - book.price) / book.mrp) * 100);
    const interactiveTab = isClone ? -1 : 0;

    return (
      <article key={isClone ? `${book.id}-clone` : book.id} className="book-card-item">
        {/* Top Cover Visual */}
        <div
          className="book-card-cover-container"
          onClick={() => {
            setSelectedBook(book);
            setDetailsModalOpen(true);
          }}
          role="button"
          tabIndex={interactiveTab}
          aria-label={`View details for ${book.title}`}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              setSelectedBook(book);
              setDetailsModalOpen(true);
            }
          }}
        >
          <BookCover
            id={book.id}
            title={book.title}
            category={book.category}
            badge={book.badge}
            format={book.format}
            coverImage={book.cover_image}
            width={136}
            height={194}
          />
          <div className="cover-hover-overlay">
            <span className="cover-hover-text">Quick View</span>
          </div>
        </div>

        {/* Book Card Details */}
        <div className="book-card-body">
          <div className="card-category-row">
            <span className="card-category-badge">{book.category}</span>
            <span className={`card-stock-status ${book.stock_quantity < 20 ? 'stock-warning' : 'stock-ok'}`}>
              {book.stock_quantity < 20 ? `Only ${book.stock_quantity} left` : 'In Stock'}
            </span>
          </div>

          <h3
            className="card-book-title"
            title={book.title}
            onClick={() => {
              setSelectedBook(book);
              setDetailsModalOpen(true);
            }}
          >
            {book.title}
          </h3>

          {/* Pricing Block */}
          <div className="card-pricing-block">
            <div className="price-tag-wrap">
              <span className="card-price">₹{book.price}</span>
              <span className="card-mrp">₹{book.mrp}</span>
              <span className="card-discount-badge">{discountPercent}% OFF</span>
            </div>
            <div className="card-qty-selector">
              <button
                type="button"
                className="qty-btn"
                tabIndex={interactiveTab}
                disabled={currentQty <= 1}
                onClick={() =>
                  setItemQuantities((prev) => ({
                    ...prev,
                    [book.id]: Math.max(1, currentQty - 1)
                  }))
                }
                aria-label="Decrease quantity"
              >
                -
              </button>
              <span className="qty-value">{currentQty}</span>
              <button
                type="button"
                className="qty-btn"
                tabIndex={interactiveTab}
                disabled={currentQty >= Math.min(20, book.stock_quantity)}
                onClick={() =>
                  setItemQuantities((prev) => ({
                    ...prev,
                    [book.id]: Math.min(book.stock_quantity, currentQty + 1)
                  }))
                }
                aria-label="Increase quantity"
              >
                +
              </button>
            </div>
          </div>

          {/* Actions Bar */}
          <div className="card-actions-wrapper">
            <div className="card-buttons-trio">
              <button
                type="button"
                className="btn btn-card-cart"
                tabIndex={interactiveTab}
                onClick={() => addToCart(book, currentQty)}
                disabled={book.stock_quantity <= 0}
              >
                <IconSparkle size={14} />
                <span>Add to Cart</span>
              </button>

              <button
                type="button"
                className="btn btn-card-buy"
                tabIndex={interactiveTab}
                onClick={() => handleBuyNow(book, currentQty)}
                disabled={book.stock_quantity <= 0}
              >
                Buy Now
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <section id="bookstore" className="bookstore-section" aria-label="Book Purchase">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="bookstore-toast" role="status">
          <IconCheck size={18} className="toast-icon" />
          <span>{toastMessage}</span>
        </div>
      )}

      <div className="container">
        {/* Section Header */}
        <div className="bookstore-header-center">
          <div className="bookstore-eyebrow">
            <span className="eyebrow-beacon" />
            <span>OFFICIAL AUTHOR STORE</span>
          </div>

          <h2 className="bookstore-title">
            Book <span className="title-highlight">Purchase</span>
          </h2>
        </div>

        {/* Special Combo Offers */}
        <section className="bookstore-combos-section" aria-label="Special Combo Offers">
          <div className="combos-header">
            <div className="combos-eyebrow">
              <span>SPECIAL COMBO OFFERS</span>
            </div>
            <h3 className="combos-title">
              Special 3-Book Combo Sets
            </h3>
          </div>

          <div className="combos-grid">
            {combos.map((combo) => {
              const discountPercent = Math.round(((combo.mrp - combo.price) / combo.mrp) * 100);

              return (
                <article
                  key={combo.id}
                  className={`combo-card ${combo.popular ? 'combo-card-popular' : ''}`}
                >
                  {combo.popular && (
                    <div className="combo-popular-ribbon">
                      <span>MOST POPULAR</span>
                    </div>
                  )}

                  {/* Authentic Poster Visual or Overlapping Fan/Stack Book Covers Visual */}
                  {combo.poster_image ? (
                    <div
                      className="combo-poster-visual"
                      onClick={() => {
                        setSelectedBook(combo);
                        setDetailsModalOpen(true);
                      }}
                      role="button"
                      tabIndex={0}
                      aria-label={`View details for ${combo.title}`}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          setSelectedBook(combo);
                          setDetailsModalOpen(true);
                        }
                      }}
                    >
                      <div className="combo-poster-frame">
                        <img
                          src={combo.poster_image}
                          alt={combo.title}
                          className="combo-poster-img"
                          loading="lazy"
                        />
                        <div className="combo-poster-sheen" aria-hidden="true" />
                      </div>
                      <div className="combo-view-details-hover">
                        <span>Quick View</span>
                      </div>
                    </div>
                  ) : (
                    <div
                      className="combo-covers-stack"
                      onClick={() => {
                        setSelectedBook(combo);
                        setDetailsModalOpen(true);
                      }}
                      role="button"
                      tabIndex={0}
                      aria-label={`View details for ${combo.title}`}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          setSelectedBook(combo);
                          setDetailsModalOpen(true);
                        }
                      }}
                    >
                      <div className={`combo-covers-group covers-count-${combo.book_covers?.length || 2}`}>
                        {combo.book_covers?.map((coverSrc, idx) => (
                          <div
                            key={idx}
                            className={`combo-cover-item cover-pos-${idx + 1}`}
                          >
                            <img
                              src={coverSrc}
                              alt={`${combo.title} - Book ${idx + 1}`}
                              className="combo-cover-img"
                              loading="lazy"
                            />
                            <div className="combo-cover-sheen" aria-hidden="true" />
                          </div>
                        ))}
                      </div>
                      <div className="combo-view-details-hover">
                        <span>Quick View</span>
                      </div>
                    </div>
                  )}

                  {/* Combo Content Body */}
                  <div className="combo-body">
                    <div className="combo-badge-row">
                      <span className="combo-badge-pill">{combo.badge}</span>
                    </div>

                    <h4
                      className="combo-title"
                      title={combo.title}
                      onClick={() => {
                        setSelectedBook(combo);
                        setDetailsModalOpen(true);
                      }}
                    >
                      {combo.title}
                    </h4>

                    {/* Pricing Box */}
                    <div className="combo-pricing-wrap">
                      <div className="combo-pricing-left">
                        <div className="combo-price-main">₹{combo.price}</div>
                        <div className="combo-price-mrp">MRP ₹{combo.mrp}</div>
                      </div>
                      <div className="combo-savings-tag">
                        Save ₹{combo.savings} ({discountPercent}% OFF)
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="combo-actions">
                      <button
                        type="button"
                        className="btn btn-combo-cart"
                        onClick={() => addToCart(combo, 1)}
                      >
                        <IconSparkle size={14} />
                        <span>Add to Cart</span>
                      </button>

                      <button
                        type="button"
                        className="btn btn-combo-buy"
                        onClick={() => handleBuyNow(combo, 1)}
                      >
                        Buy Now
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Filter and Search Bar */}
        <div className="bookstore-filter-bar">
          {/* Category Tabs */}
          <div className="category-scroll-container">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`category-tab-btn ${selectedCategory === cat ? 'active' : ''}`}
                onClick={() => setSelectedCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Search Box */}
          <div className="bookstore-search-box">
            <IconSearch size={18} className="search-icon" />
            <input
              type="text"
              className="search-input"
              placeholder="Search by title, topic, or keyword..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search Books"
            />
            {searchQuery && (
              <button
                type="button"
                className="search-clear-btn"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                <IconClose size={16} />
              </button>
            )}
          </div>
        </div>

        {/* Book Catalogue Grid */}
        {loading ? (
          <div className="bookstore-loading-state">
            <div className="bookstore-spinner" />
            <p>Loading official bookstore catalogue...</p>
          </div>
        ) : filteredBooks.length === 0 ? (
          <div className="bookstore-no-results">
            <div className="no-results-icon">📖</div>
            <h3>No Books Found</h3>
            <p>No titles matched your search query "{searchQuery}".</p>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('All Books');
              }}
            >
              Reset Filters
            </button>
          </div>
        ) : isMarquee ? (
          <div className="books-marquee-viewport" aria-label="Book Catalogue Carousel">
            <div className="books-marquee-track">
              <div className="books-marquee-group">
                {filteredBooks.map((book) => renderBookCard(book, false))}
              </div>
              <div className="books-marquee-group" aria-hidden="true">
                {filteredBooks.map((book) => renderBookCard(book, true))}
              </div>
            </div>
          </div>
        ) : (
          <div className="books-product-single">
            {filteredBooks.map((book) => renderBookCard(book, false))}
          </div>
        )}
      </div>

      {/* Book Details Modal */}
      <BookDetailsModal
        book={selectedBook}
        isOpen={detailsModalOpen}
        onClose={() => setDetailsModalOpen(false)}
        onAddToCart={addToCart}
        onBuyNow={handleBuyNow}
      />

      {/* Slide-Over Shopping Cart Drawer */}
      <CartDrawer
        isOpen={cartDrawerOpen}
        onClose={() => setCartDrawerOpen(false)}
        cartItems={cartItems}
        onUpdateQuantity={updateQuantity}
        onRemoveItem={removeFromCart}
        onProceedToCheckout={() => {
          setCartDrawerOpen(false);
          setCheckoutModalOpen(true);
        }}
      />

      {/* Secure Checkout Modal */}
      <CheckoutModal
        isOpen={checkoutModalOpen}
        onClose={() => setCheckoutModalOpen(false)}
        cartItems={cartItems}
        onOrderSuccess={handleOrderSuccess}
      />
    </section>
  );
};
