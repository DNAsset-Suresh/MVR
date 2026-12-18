import React from 'react';

export const AudioWaveform = ({ isActive = false, mode = 'idle' }) => {
  // mode can be: 'listening', 'speaking', or 'idle'
  const barCount = 12;

  return (
    <div
      className={`audio-waveform ${isActive ? 'active' : 'idle'} mode-${mode}`}
      aria-hidden="true"
    >
      {Array.from({ length: barCount }).map((_, index) => (
        <span
          key={index}
          className="waveform-bar"
          style={{
            animationDelay: isActive ? `${(index * 0.08).toFixed(2)}s` : '0s'
          }}
        />
      ))}
    </div>
  );
};
