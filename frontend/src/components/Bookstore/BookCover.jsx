import React from 'react';

/**
 * High-Fidelity 3D Book Cover Component.
 * Supports authentic photographic book covers with realistic 3D spine and gloss,
 * as well as SVG foil styling for additional works.
 */
export const BookCover = ({
  id,
  title,
  category,
  badge,
  format = 'Paperback',
  className = '',
  width = 200,
  height = 290,
  coverImage
}) => {
  // Map real author book images by ID (served from /public)
  const imageCoverMap = {
    'architecture-of-mindset': '/book-vizhumun-ezhumin.jpg',
    'vizhumun-ezhumin': '/book-vizhumun-ezhumin.jpg',
    'igniting-the-spark': '/book-oru-nimidakkathai.jpg',
    'oru-nimidakkathai': '/book-oru-nimidakkathai.jpg',
    'art-of-transformative-speech': '/book-oru-nimidak-kavithai.jpg',
    'oru-nimidak-kavithai': '/book-oru-nimidak-kavithai.jpg',
    'inspire-empower-transform': '/book-oru-nimidakkathai-part1.jpg',
    'oru-nimidak-kathai-part-1': '/book-oru-nimidakkathai-part1.jpg',
    'resilience-in-the-storm': '/book-oru-nimidakkathai-part2.jpg',
    'oru-nimidak-kathai-part-2': '/book-oru-nimidakkathai-part2.jpg',
    'executive-synergy': '/book-kaathirungal-kaadhalipom.jpg',
    'kaathirungal-kaadhalipom': '/book-kaathirungal-kaadhalipom.jpg',
    'combo-mvr-signature-trio': '/combo-offer-poster.jpg',
    'combo-mvr-classic-trio': '/combo-offer-classic-trio.jpg',
  };

  const resolvedCoverImage = coverImage || imageCoverMap[id];
  // Color themes based on book category
  const themeMap = {
    'architecture-of-mindset': {
      bgGrad: ['#0B132B', '#1C2541', '#3A506B'],
      accent: '#F59E0B',
      accentGlow: 'rgba(245, 158, 11, 0.4)',
      pattern: 'geometric'
    },
    'igniting-the-spark': {
      bgGrad: ['#1A0B2E', '#3B185F', '#5F1875'],
      accent: '#EC4899',
      accentGlow: 'rgba(236, 72, 153, 0.4)',
      pattern: 'spark'
    },
    'art-of-transformative-speech': {
      bgGrad: ['#06283D', '#1363DF', '#47B5FF'],
      accent: '#38BDF8',
      accentGlow: 'rgba(56, 189, 248, 0.4)',
      pattern: 'waves'
    },
    'inspire-empower-transform': {
      bgGrad: ['#1C1917', '#292524', '#44403C'],
      accent: '#EAB308',
      accentGlow: 'rgba(234, 179, 8, 0.4)',
      pattern: 'creed'
    },
    'resilience-in-the-storm': {
      bgGrad: ['#064E3B', '#047857', '#10B981'],
      accent: '#34D399',
      accentGlow: 'rgba(52, 211, 153, 0.4)',
      pattern: 'storm'
    },
    'executive-synergy': {
      bgGrad: ['#1E1B4B', '#312E81', '#4338CA'],
      accent: '#818CF8',
      accentGlow: 'rgba(129, 140, 248, 0.4)',
      pattern: 'synergy'
    }
  };

  const theme = themeMap[id] || themeMap['architecture-of-mindset'];

  return (
    <div className={`book-3d-wrapper ${className}`} style={{ width, height }}>
      <div className="book-3d-card">
        {/* Book Spine 3D illusion */}
        <div className="book-spine-edge" aria-hidden="true" />

        {resolvedCoverImage ? (
          <div className="book-real-cover-wrap">
            <img
              src={resolvedCoverImage}
              alt={title || 'Madurai V Ramakrishnan Book'}
              className="book-real-cover-image"
              loading="lazy"
            />
            {/* Realistic Spine Sheen & Page Emboss */}
            <div className="book-real-cover-sheen" aria-hidden="true" />
          </div>
        ) : (
          <svg
          viewBox="0 0 240 350"
          width="100%"
          height="100%"
          className="book-svg-cover"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id={`bg-grad-${id}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={theme.bgGrad[0]} />
              <stop offset="50%" stopColor={theme.bgGrad[1]} />
              <stop offset="100%" stopColor={theme.bgGrad[2]} />
            </linearGradient>

            <linearGradient id={`gold-foil-${id}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#CA8A04" />
              <stop offset="25%" stopColor="#FDE047" />
              <stop offset="50%" stopColor="#EAB308" />
              <stop offset="75%" stopColor="#FEF08A" />
              <stop offset="100%" stopColor="#CA8A04" />
            </linearGradient>

            <linearGradient id={`sheen-${id}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.22)" />
              <stop offset="8%" stopColor="rgba(255,255,255,0.06)" />
              <stop offset="18%" stopColor="rgba(0,0,0,0.25)" />
              <stop offset="22%" stopColor="rgba(255,255,255,0.0)" />
              <stop offset="85%" stopColor="rgba(255,255,255,0.0)" />
              <stop offset="100%" stopColor="rgba(0,0,0,0.3)" />
            </linearGradient>

            <filter id={`glow-${id}`} x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feComposite in="SourceGraphic" in2="blur" operator="over" />
            </filter>
          </defs>

          {/* Book Base Background */}
          <rect width="240" height="350" rx="4" fill={`url(#bg-grad-${id})`} />

          {/* Background Abstract Geometric Accent */}
          <g opacity="0.18">
            <circle cx="120" cy="140" r="85" fill="none" stroke={theme.accent} strokeWidth="1.5" strokeDasharray="4 3" />
            <circle cx="120" cy="140" r="110" fill="none" stroke="#FFFFFF" strokeWidth="0.8" />
            <polygon points="120,40 210,190 30,190" fill="none" stroke={theme.accent} strokeWidth="1" />
            <polygon points="120,240 30,90 210,90" fill="none" stroke="#FFFFFF" strokeWidth="0.6" strokeDasharray="3 3" />
          </g>

          {/* Golden Frame Border */}
          <rect
            x="12"
            y="12"
            width="216"
            height="326"
            rx="2"
            fill="none"
            stroke={`url(#gold-foil-${id})`}
            strokeWidth="1.2"
            opacity="0.8"
          />
          <rect
            x="16"
            y="16"
            width="208"
            height="318"
            rx="2"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="0.5"
            opacity="0.3"
          />

          {/* Top Header Badge */}
          <g transform="translate(120, 36)">
            <rect x="-65" y="-10" width="130" height="20" rx="10" fill="rgba(0,0,0,0.6)" stroke={`url(#gold-foil-${id})`} strokeWidth="0.8" />
            <text
              textAnchor="middle"
              y="3"
              fill={`url(#gold-foil-${id})`}
              fontSize="7.5"
              fontFamily="system-ui, sans-serif"
              fontWeight="700"
              letterSpacing="1.5"
            >
              OFFICIAL PUBLICATION
            </text>
          </g>

          {/* Central Author Monogram Emblem */}
          <g transform="translate(120, 100)">
            <circle cx="0" cy="0" r="32" fill="rgba(0,0,0,0.4)" stroke={theme.accent} strokeWidth="1.5" filter={`url(#glow-${id})`} />
            <circle cx="0" cy="0" r="28" fill="none" stroke={`url(#gold-foil-${id})`} strokeWidth="1" />
            <text
              textAnchor="middle"
              y="7"
              fill={`url(#gold-foil-${id})`}
              fontSize="20"
              fontFamily="'Outfit', system-ui, sans-serif"
              fontWeight="800"
              letterSpacing="2"
            >
              MVR
            </text>
          </g>

          {/* Book Title */}
          <g transform="translate(120, 185)">
            <text
              textAnchor="middle"
              y="0"
              fill="#FFFFFF"
              fontSize="15"
              fontFamily="'Outfit', system-ui, sans-serif"
              fontWeight="800"
              letterSpacing="0.8"
              filter="drop-shadow(0 2px 4px rgba(0,0,0,0.8))"
            >
              {title.length > 24 ? title.slice(0, 22) + '...' : title}
            </text>
            <text
              textAnchor="middle"
              y="18"
              fill={theme.accent}
              fontSize="9"
              fontFamily="system-ui, sans-serif"
              fontWeight="600"
              letterSpacing="1.2"
              textTransform="uppercase"
            >
              {category}
            </text>
          </g>

          {/* Elegant Divider */}
          <line x1="60" y1="225" x2="180" y2="225" stroke={`url(#gold-foil-${id})`} strokeWidth="1" opacity="0.7" />
          <polygon points="120,222 123,225 120,228 117,225" fill={`url(#gold-foil-${id})`} />

          {/* Author Name */}
          <g transform="translate(120, 265)">
            <text
              textAnchor="middle"
              y="0"
              fill={`url(#gold-foil-${id})`}
              fontSize="12"
              fontFamily="'Outfit', system-ui, sans-serif"
              fontWeight="700"
              letterSpacing="2"
            >
              MADURAI V
            </text>
            <text
              textAnchor="middle"
              y="14"
              fill="#FFFFFF"
              fontSize="10"
              fontFamily="'Outfit', system-ui, sans-serif"
              fontWeight="600"
              letterSpacing="2.5"
            >
              RAMAKRISHNAN
            </text>
            <text
              textAnchor="middle"
              y="28"
              fill="rgba(255,255,255,0.7)"
              fontSize="7"
              fontFamily="system-ui, sans-serif"
              letterSpacing="1"
            >
              MOTIVATIONAL SPEAKER & MENTOR
            </text>
          </g>

          {/* Bottom Bar: Format & Creed */}
          <g transform="translate(120, 326)">
            <text
              textAnchor="middle"
              fill={theme.accent}
              fontSize="7"
              fontFamily="system-ui, sans-serif"
              fontWeight="600"
              letterSpacing="1.2"
            >
              {format ? `${format.toUpperCase()} · ` : ''}INSPIRE · EMPOWER · TRANSFORM
            </text>
          </g>

          {/* Realistic Spine & Gloss Overlay */}
          <rect width="240" height="350" rx="4" fill={`url(#sheen-${id})`} pointerEvents="none" />
        </svg>
        )}

        {/* Floating Category / Bestseller Badge */}
        {badge && (
          <span className="book-cover-badge-pill">
            {badge}
          </span>
        )}
      </div>
    </div>
  );
};
