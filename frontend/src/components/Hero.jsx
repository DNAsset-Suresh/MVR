import React, { lazy, Suspense, useRef } from 'react';
import speakerImg from '../assets/speaker-mvr-cutout.png';
import { usePremiumMotion } from './MotionContext';

const OrbitalScene = lazy(() => import('./OrbitalScene'));

export const Hero = () => {
  const { enabled } = usePremiumMotion();
  const portrait = useRef(null);
  function tilt(event) {
    if (!enabled || event.pointerType === 'touch') return;
    const rect = event.currentTarget.getBoundingClientRect();
    portrait.current?.style.setProperty('--tilt-x', `${((event.clientY - rect.top) / rect.height - 0.5) * -5}deg`);
    portrait.current?.style.setProperty('--tilt-y', `${((event.clientX - rect.left) / rect.width - 0.5) * 7}deg`);
  }
  function resetTilt() {
    portrait.current?.style.setProperty('--tilt-x', '0deg');
    portrait.current?.style.setProperty('--tilt-y', '0deg');
  }
  return (
    <section id="hero" className="mvr-premium-hero">
      <div className="mvr-hero-grid" aria-hidden="true" />
      <div className="container mvr-hero-layout">
        <div className="mvr-hero-copy">

          <h1>Inspiring minds<br />Opening up<br /><em>possibility</em></h1>

          <div className="mvr-hero-actions">
            <a className="mvr-button mvr-button-gold" href="#booking">Invite MVR to speak <span aria-hidden="true">↗</span></a>
          </div>

        </div>
        <div className="mvr-portrait-stage" onPointerMove={tilt} onPointerLeave={resetTilt}>
          <div className="mvr-portrait-ambient" aria-hidden="true" />
          <Suspense fallback={null}><OrbitalScene enabled={enabled} /></Suspense>

          <div
            className="mvr-portrait-circle"
            ref={portrait}
            tabIndex={0}
            aria-label="Madurai V Ramakrishnan, Motivational Speaker portrait"
          >
            <div className="mvr-circle-pop-stage">
              <img
                className="mvr-circle-portrait-img"
                src={speakerImg}
                alt="Madurai V Ramakrishnan"
                fetchPriority="high"
                width="450"
                height="554"
              />
            </div>
          </div>

          <div className="mvr-portrait-caption">
            <span>MADURAI V</span>
            <strong>Ramakrishnan</strong>
            <small>MOTIVATIONAL SPEAKER</small>
          </div>
        </div>
      </div>
      <div className="container mvr-hero-footer">
        <a href="#services"><span>01</span> Speaking & workshops <i aria-hidden="true">↗</i></a>
        <a href="#bookstore"><span>02</span> Books & perspectives <i aria-hidden="true">↗</i></a>
        <a href="#availability"><span>03</span> Plan your event <i aria-hidden="true">↗</i></a>
        <a className="mvr-scroll-link" href="#achievements">SCROLL TO EXPLORE <span aria-hidden="true">↓</span></a>
      </div>
    </section>
  );
};

export default Hero;
