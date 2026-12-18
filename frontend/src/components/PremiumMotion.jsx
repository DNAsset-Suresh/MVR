import React, { useEffect, useState } from 'react';
import { MotionContext } from './MotionContext';

export function PremiumMotion({ children }) {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [paused, setPaused] = useState(() => {
    try { return localStorage.getItem('mvr-motion-paused') === 'true'; } catch { return false; }
  });
  const enabled = !reduced && !paused;

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.mvrMotion = enabled ? 'on' : 'off';
    const elements = [...document.querySelectorAll('.premium-site main > section:not(#hero) > .container')];
    if (!enabled || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        entry.target.classList.remove('mvr-reveal-pending');
        entry.target.classList.add('mvr-revealed');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.06 });
    elements.forEach(element => {
      // Do not hide visible content or leave anchored sections invisible.
      if (element.getBoundingClientRect().top > window.innerHeight) {
        element.classList.add('mvr-reveal-pending');
        observer.observe(element);
      }
    });
    return () => {
      observer.disconnect();
      elements.forEach(element => element.classList.remove('mvr-reveal-pending', 'mvr-revealed'));
    };
  }, [enabled]);

  function toggleMotion() {
    setPaused(value => {
      try { localStorage.setItem('mvr-motion-paused', String(!value)); } catch { /* storage is optional */ }
      return !value;
    });
  }

  return (
    <MotionContext.Provider value={{ enabled }}>
      {children}
      <button className="mvr-motion-control" type="button" onClick={toggleMotion}
        disabled={reduced} aria-pressed={paused || reduced}
        aria-label={reduced ? 'Reduced motion follows your device settings' : enabled ? 'Pause decorative animations' : 'Resume decorative animations'}>
        <span aria-hidden="true">{enabled ? 'Ⅱ' : '▷'}</span>
        {reduced ? 'Reduced motion' : enabled ? 'Pause motion' : 'Resume motion'}
      </button>
    </MotionContext.Provider>
  );
}
