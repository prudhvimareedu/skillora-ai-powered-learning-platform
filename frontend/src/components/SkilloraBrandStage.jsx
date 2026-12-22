import React, { useRef, useState } from 'react';

const BRAND_LETTERS = ['S', 'K', 'I', 'L', 'L', 'O', 'R', 'A'];

const NODES = [
  { id: 'n1', cx: 64, cy: 232, r: 4.5, label: 'Curiosity', delay: 0.25 },
  { id: 'n2', cx: 128, cy: 192, r: 5.5, label: 'Learn', delay: 0.42 },
  { id: 'n3', cx: 112, cy: 126, r: 3.8, label: '', delay: 0.55 },
  { id: 'n4', cx: 196, cy: 158, r: 5.5, label: 'Practice', delay: 0.68 },
  { id: 'n5', cx: 214, cy: 96, r: 4, label: '', delay: 0.8 },
  { id: 'n6', cx: 274, cy: 122, r: 6, label: 'Improve', delay: 0.92 },
  { id: 'n7', cx: 312, cy: 174, r: 3.8, label: '', delay: 1.04 },
  { id: 'n8', cx: 344, cy: 76, r: 7, label: 'Achieve', delay: 1.18, apex: true },
];

const EDGES = [
  [0, 1],
  [1, 2],
  [1, 3],
  [2, 4],
  [3, 4],
  [3, 5],
  [4, 5],
  [5, 6],
  [5, 7],
  [4, 7],
];

/**
 * Original Skillora Identity Animation representing learning, connected knowledge,
 * structured growth, and achievement. Supports both Landing hero & split-screen Auth.
 */
export function SkilloraBrandStage({ variant = 'hero', compact = false }) {
  const stageRef = useRef(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  const handlePointerMove = (e) => {
    if (
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
      document.documentElement.getAttribute('data-reduced-motion') === 'true'
    ) {
      return;
    }
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ x: nx * 10, y: ny * 8 });
  };

  const resetTilt = () => setTilt({ x: 0, y: 0 });

  return (
    <div
      ref={stageRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetTilt}
      className={`brand-stage ${variant === 'auth' ? 'brand-stage-auth' : ''} ${compact ? 'brand-stage-compact' : ''}`}
      aria-label="Skillora — Learn. Improve. Achieve."
    >
      {/* Subtle architectural coordinate grid */}
      <div className="brand-stage-grid" aria-hidden="true" />

      {/* Knowledge Constellation Graphic */}
      <div
        className="brand-constellation-wrap"
        style={{
          transform: `translate3d(${tilt.x}px, ${tilt.y}px, 0)`,
        }}
        aria-hidden="true"
      >
        <svg className="brand-constellation-svg" viewBox="0 0 400 280" fill="none" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id={`skLine-${variant}`} x1="60" y1="240" x2="350" y2="70" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="var(--brand-primary)" stopOpacity="0.35" />
              <stop offset="60%" stopColor="var(--brand-secondary)" stopOpacity="0.7" />
              <stop offset="100%" stopColor="var(--brand-accent-gold)" stopOpacity="0.9" />
            </linearGradient>
          </defs>

          {/* Architectural compass arcs */}
          <circle cx="200" cy="148" r="118" stroke="var(--border-strong)" strokeOpacity="0.45" strokeDasharray="3 8" strokeWidth="1" className="brand-arc-slow" />
          <circle cx="200" cy="148" r="76" stroke="var(--brand-primary)" strokeOpacity="0.16" strokeWidth="1" />

          {/* Ascending primary trajectory */}
          <path
            d="M 64 232 L 128 192 L 196 158 L 274 122 L 344 76"
            stroke={`url(#skLine-${variant})`}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="brand-trajectory"
          />

          {/* Connecting knowledge network edges */}
          {EDGES.map(([a, b], i) => (
            <line
              key={`e-${i}`}
              x1={NODES[a].cx}
              y1={NODES[a].cy}
              x2={NODES[b].cx}
              y2={NODES[b].cy}
              stroke="var(--brand-primary)"
              strokeOpacity="0.28"
              strokeWidth="1.2"
              className="brand-edge"
              style={{ animationDelay: `${0.18 + i * 0.08}s` }}
            />
          ))}

          {/* Knowledge milestone nodes */}
          {NODES.map((n) => (
            <g key={n.id} className="brand-node" style={{ animationDelay: `${n.delay}s` }}>
              {n.apex && (
                <circle
                  cx={n.cx}
                  cy={n.cy}
                  r="16"
                  fill="none"
                  stroke="var(--brand-accent-gold)"
                  strokeWidth="1.4"
                  strokeOpacity="0.55"
                  className="brand-apex-ring"
                />
              )}
              <circle
                cx={n.cx}
                cy={n.cy}
                r={n.r}
                fill={n.apex ? 'var(--brand-accent-gold)' : 'var(--brand-primary)'}
                stroke="var(--bg-card-solid)"
                strokeWidth="2"
              />
              {n.label && (
                <text
                  x={n.cx}
                  y={n.apex ? n.cy - 18 : n.cy + 20}
                  textAnchor="middle"
                  fill="var(--text-secondary)"
                  fontSize="10.5"
                  fontWeight="600"
                  letterSpacing="0.06em"
                >
                  {n.label.toUpperCase()}
                </text>
              )}
            </g>
          ))}
        </svg>
      </div>

      {/* Assembling SKILLORA Letter Wordmark */}
      <div className="brand-wordmark-block">
        <div className="brand-letters" aria-label="SKILLORA">
          {BRAND_LETTERS.map((ch, idx) => (
            <span
              key={`${ch}-${idx}`}
              className="brand-letter-slot"
            >
              <span
                className="brand-letter"
                style={{ animationDelay: `${0.18 + idx * 0.065}s` }}
              >
                {ch}
              </span>
            </span>
          ))}
        </div>
        <div className="brand-rule" aria-hidden="true" />
        <p className="brand-tagline">Learn. Improve. Achieve.</p>
      </div>

      {/* Structured Learning Pillars (hidden in compact mobile view) */}
      {!compact && (
        <div className="brand-pillars">
          {[
            ['01', 'Learn', 'Structured clarity across every topic'],
            ['02', 'Improve', 'Targeted AI feedback & measurable progress'],
            ['03', 'Achieve', 'Interview-ready confidence & career growth'],
          ].map(([num, title, desc], idx) => (
            <div key={num} className="brand-pillar" style={{ animationDelay: `${0.85 + idx * 0.12}s` }}>
              <span className="brand-pillar-num">{num}</span>
              <div>
                <div className="brand-pillar-title">{title}</div>
                <div className="brand-pillar-desc">{desc}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
