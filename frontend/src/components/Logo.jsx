import React from 'react';

export function Logo({ size = 36, showText = true, showTagline = false, lightText = false }) {
  return (
    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, userSelect: 'none' }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="Skillora Logo"
      >
        <defs>
          <linearGradient id="skilloraGrad" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1e4d6b" />
            <stop offset="100%" stopColor="#1f6f68" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="14" fill="url(#skilloraGrad)" />
        <path
          d="M42 20c-2.8-2.6-6.8-3.5-11-2.8-5.4.9-8.8 4.4-8.8 8.3 0 4.6 4.2 6.8 9.8 7.8 5.2 1 8.5 2.4 8.5 5.5 0 3.3-3.5 5.7-8.6 5.7-4.4 0-8-1.6-10.3-4.2"
          stroke="#faf8f5"
          strokeWidth="4.4"
          strokeLinecap="round"
        />
        <circle cx="47" cy="17" r="3.8" fill="#d4b06b" />
      </svg>
      {showText && (
        <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.1 }}>
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 800,
              fontSize: size >= 40 ? '1.3rem' : '1.1rem',
              letterSpacing: '-0.02em',
              color: lightText ? '#eef0f4' : 'var(--text)',
            }}
          >
            SKILLORA
          </span>
          {showTagline && (
            <span style={{ fontSize: '0.68rem', color: lightText ? '#98a2b3' : 'var(--text-muted)', fontWeight: 500 }}>
              Learn. Improve. Achieve.
            </span>
          )}
        </div>
      )}
    </div>
  );
}
