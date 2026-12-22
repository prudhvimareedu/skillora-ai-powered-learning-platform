import React, { useEffect, useRef } from 'react';
import { useApp } from '../contexts/AppContext';

/**
 * Full-hero ambient Canvas 2D particle, golden bokeh, and drifting botanical leaves layer.
 * Lightweight, high-DPI, theme-aware, pauses when tab hidden or reduced-motion is enabled.
 */
export function HeroAmbientCanvas() {
  const canvasRef = useRef(null);
  const { settings } = useApp();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const prefersReduced =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || settings.reduced_motion;

    let width = 0;
    let height = 0;
    let rafId = null;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = parent.clientWidth;
      height = parent.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const isDark = settings.theme === 'dark';
    const isMobile = window.innerWidth < 768;
    const particleCount = isMobile ? 22 : 42;
    const leafCount = isMobile ? 5 : 10;

    const particles = Array.from({ length: particleCount }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 1.4 + Math.random() * 4.2,
      vy: 0.16 + Math.random() * 0.34,
      vx: (Math.random() - 0.5) * 0.25,
      phase: Math.random() * Math.PI * 2,
      hue: i % 3 === 0 ? 'gold' : i % 3 === 1 ? 'violet' : 'sky',
      alpha: 0.22 + Math.random() * 0.45,
    }));

    const leaves = Array.from({ length: leafCount }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: 10 + Math.random() * 14,
      vy: 0.22 + Math.random() * 0.35,
      vx: 0.18 + Math.random() * 0.28,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.012,
      swayPhase: Math.random() * Math.PI * 2,
      tint: i % 2 === 0 ? 'gold' : 'sage',
    }));

    const drawLeaf = (l) => {
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(l.angle);
      const s = l.size;
      const grad = ctx.createLinearGradient(-s, -s * 0.3, s, s * 0.4);
      if (l.tint === 'gold') {
        grad.addColorStop(0, isDark ? 'rgba(251,191,36,0.42)' : 'rgba(245,158,11,0.32)');
        grad.addColorStop(1, isDark ? 'rgba(167,139,250,0.22)' : 'rgba(124,58,237,0.18)');
      } else {
        grad.addColorStop(0, isDark ? 'rgba(52,211,153,0.36)' : 'rgba(16,185,129,0.26)');
        grad.addColorStop(1, isDark ? 'rgba(56,189,248,0.2)' : 'rgba(59,130,246,0.16)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-s, 0);
      ctx.bezierCurveTo(-s * 0.4, -s * 0.58, s * 0.5, -s * 0.45, s, 0);
      ctx.bezierCurveTo(s * 0.5, s * 0.45, -s * 0.4, s * 0.58, -s, 0);
      ctx.fill();
      ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.18)' : 'rgba(124,58,237,0.14)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(-s * 0.85, 0);
      ctx.lineTo(s * 0.8, 0);
      ctx.stroke();
      ctx.restore();
    };

    const drawFrame = (t) => {
      ctx.clearRect(0, 0, width, height);

      // Drifting glowing bokeh & pollen particles
      for (const p of particles) {
        if (!prefersReduced) {
          p.y -= p.vy;
          p.x += p.vx + Math.sin(t * 0.0008 + p.phase) * 0.22;
          if (p.y < -12) {
            p.y = height + 12;
            p.x = Math.random() * width;
          }
          if (p.x < -12) p.x = width + 12;
          if (p.x > width + 12) p.x = -12;
        }
        const twinkle = 0.65 + 0.35 * Math.sin(t * 0.002 + p.phase);
        const a = p.alpha * twinkle;
        let core;
        if (p.hue === 'gold') core = isDark ? `rgba(253, 224, 71, ${a})` : `rgba(245, 158, 11, ${a * 0.85})`;
        else if (p.hue === 'violet') core = isDark ? `rgba(196, 181, 253, ${a})` : `rgba(124, 58, 237, ${a * 0.65})`;
        else core = isDark ? `rgba(125, 211, 252, ${a})` : `rgba(37, 99, 235, ${a * 0.6})`;

        const rad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 2.4);
        rad.addColorStop(0, core);
        rad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = rad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Softly tumbling translucent botanical leaves
      for (const l of leaves) {
        if (!prefersReduced) {
          l.y += l.vy;
          l.x += l.vx + Math.sin(t * 0.0009 + l.swayPhase) * 0.45;
          l.angle += l.spin;
          if (l.y > height + 30 || l.x > width + 30) {
            l.y = -24;
            l.x = Math.random() * width * 0.9;
          }
        }
        drawLeaf(l);
      }

      if (!prefersReduced) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    const handleVisibility = () => {
      if (document.hidden && rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      } else if (!document.hidden && !rafId && !prefersReduced) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    drawFrame(0);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [settings.theme, settings.reduced_motion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="hero-ambient-canvas"
    />
  );
}

const OUTER_PETALS = Array.from({ length: 8 }, (_, i) => i * 45);
const MID_PETALS = Array.from({ length: 8 }, (_, i) => i * 45 + 22.5);
const INNER_PETALS = Array.from({ length: 6 }, (_, i) => i * 60 + 15);
const STAMENS = Array.from({ length: 12 }, (_, i) => i * 30);

/**
 * Cinematic SVG blooming lotus flower with an emerging, naturally flapping iridescent butterfly.
 */
export function CinematicBloomScene() {
  return (
    <div className="bloom-stage" aria-label="Animated blooming flower and emerging butterfly representing growth and learning">
      {/* Warm golden & aurora backlight halos */}
      <div className="bloom-aura bloom-aura-gold" />
      <div className="bloom-aura bloom-aura-violet" />

      {/* Organic Blooming Flower SVG */}
      <svg className="bloom-svg" viewBox="0 0 420 420" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fef08a" stopOpacity="1" />
            <stop offset="45%" stopColor="#fbbf24" stopOpacity="0.88" />
            <stop offset="78%" stopColor="#c084fc" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#7c3aed" stopOpacity="0" />
          </radialGradient>

          <linearGradient id="outerPetalGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#a78bfa" stopOpacity="0.92" />
            <stop offset="55%" stopColor="#6366f1" stopOpacity="0.72" />
            <stop offset="100%" stopColor="#fef3c7" stopOpacity="0.85" />
          </linearGradient>

          <linearGradient id="midPetalGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e879f9" stopOpacity="0.88" />
            <stop offset="48%" stopColor="#8b5cf6" stopOpacity="0.82" />
            <stop offset="100%" stopColor="#fde68a" stopOpacity="0.92" />
          </linearGradient>

          <linearGradient id="innerPetalGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fde68a" stopOpacity="0.96" />
            <stop offset="55%" stopColor="#f9a8d4" stopOpacity="0.84" />
            <stop offset="100%" stopColor="#a78bfa" stopOpacity="0.9" />
          </linearGradient>

          <linearGradient id="wingForeGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7c3aed" />
            <stop offset="45%" stopColor="#3b82f6" />
            <stop offset="82%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#fde047" />
          </linearGradient>

          <linearGradient id="wingHindGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#9333ea" />
            <stop offset="58%" stopColor="#6366f1" />
            <stop offset="100%" stopColor="#fbbf24" />
          </linearGradient>

          <filter id="softGlow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Soft radiant light ring */}
        <circle cx="210" cy="222" r="158" fill="url(#coreGlow)" opacity="0.46" className="bloom-halo-pulse" />

        {/* Subtle luminous concentric rings */}
        <circle cx="210" cy="222" r="126" stroke="url(#midPetalGrad)" strokeOpacity="0.22" strokeWidth="1.2" strokeDasharray="6 10" className="bloom-ring-spin" />
        <circle cx="210" cy="222" r="160" stroke="url(#innerPetalGrad)" strokeOpacity="0.16" strokeWidth="1" strokeDasharray="4 14" className="bloom-ring-spin-rev" />

        {/* Flower group (centered slightly lower so butterfly emerges upward gracefully) */}
        <g transform="translate(210, 222)" className="flower-breathe">
          {/* Outer Silk Petals */}
          {OUTER_PETALS.map((deg, idx) => (
            <g key={`o-${deg}`} transform={`rotate(${deg})`}>
              <g className="petal-outer" style={{ animationDelay: `${0.08 + idx * 0.06}s` }}>
                <path
                  d="M0,0 C-36,-32 -44,-92 0,-128 C44,-92 36,-32 0,0 Z"
                  fill="url(#outerPetalGrad)"
                  stroke="rgba(255,255,255,0.48)"
                  strokeWidth="1.1"
                />
                <path
                  d="M0,-8 C-3,-46 -3,-82 0,-118"
                  stroke="rgba(255,255,255,0.38)"
                  strokeWidth="0.9"
                  strokeLinecap="round"
                />
              </g>
            </g>
          ))}

          {/* Middle Overlapping Petals */}
          {MID_PETALS.map((deg, idx) => (
            <g key={`m-${deg}`} transform={`rotate(${deg})`}>
              <g className="petal-mid" style={{ animationDelay: `${0.42 + idx * 0.06}s` }}>
                <path
                  d="M0,0 C-29,-24 -34,-74 0,-102 C34,-74 29,-24 0,0 Z"
                  fill="url(#midPetalGrad)"
                  stroke="rgba(255,255,255,0.58)"
                  strokeWidth="1.1"
                />
                <path
                  d="M0,-10 C0,-42 0,-68 0,-94"
                  stroke="rgba(255,255,255,0.42)"
                  strokeWidth="0.8"
                  strokeLinecap="round"
                />
              </g>
            </g>
          ))}

          {/* Inner Luminous Petals */}
          {INNER_PETALS.map((deg, idx) => (
            <g key={`i-${deg}`} transform={`rotate(${deg})`}>
              <g className="petal-inner" style={{ animationDelay: `${0.78 + idx * 0.07}s` }}>
                <path
                  d="M0,0 C-22,-18 -24,-52 0,-70 C24,-52 22,-18 0,0 Z"
                  fill="url(#innerPetalGrad)"
                  stroke="rgba(255,255,255,0.68)"
                  strokeWidth="1.1"
                />
              </g>
            </g>
          ))}

          {/* Golden Stamens */}
          {STAMENS.map((deg, idx) => (
            <g key={`s-${deg}`} transform={`rotate(${deg})`} className="stamen-glow" style={{ animationDelay: `${1.05 + idx * 0.04}s` }}>
              <path d="M0,0 Q3,-18 0,-34" stroke="#fef08a" strokeWidth="1.2" strokeLinecap="round" opacity="0.9" />
              <circle cx="0" cy="-35" r="2.8" fill="#fbbf24" filter="url(#softGlow)" />
            </g>
          ))}

          {/* Glowing Golden Nectar Core */}
          <circle cx="0" cy="0" r="22" fill="url(#coreGlow)" filter="url(#softGlow)" className="core-pulse" />
          <circle cx="0" cy="0" r="10" fill="#fef08a" opacity="0.95" />
        </g>

        {/* Emerging Iridescent Butterfly */}
        <g className="butterfly-flight">
          <g transform="translate(210, 128) rotate(-14)">
            {/* Left Wing Pair */}
            <g className="wing-left">
              <path
                d="M-3,-2 C-28,-38 -64,-34 -62,-4 C-60,16 -30,14 -3,3 Z"
                fill="url(#wingForeGrad)"
                stroke="rgba(255,255,255,0.65)"
                strokeWidth="1"
              />
              <path
                d="M-3,4 C-26,8 -44,24 -36,42 C-28,54 -8,34 -3,10 Z"
                fill="url(#wingHindGrad)"
                stroke="rgba(255,255,255,0.55)"
                strokeWidth="0.9"
              />
              <circle cx="-42" cy="-12" r="4" fill="#fef08a" opacity="0.82" />
              <circle cx="-26" cy="-4" r="2.5" fill="#e0f2fe" opacity="0.85" />
              <circle cx="-24" cy="28" r="2.8" fill="#fde68a" opacity="0.72" />
            </g>

            {/* Right Wing Pair */}
            <g className="wing-right">
              <path
                d="M3,-2 C28,-38 64,-34 62,-4 C60,16 30,14 3,3 Z"
                fill="url(#wingForeGrad)"
                stroke="rgba(255,255,255,0.65)"
                strokeWidth="1"
              />
              <path
                d="M3,4 C26,8 44,24 36,42 C28,54 8,34 3,10 Z"
                fill="url(#wingHindGrad)"
                stroke="rgba(255,255,255,0.55)"
                strokeWidth="0.9"
              />
              <circle cx="42" cy="-12" r="4" fill="#fef08a" opacity="0.82" />
              <circle cx="26" cy="-4" r="2.5" fill="#e0f2fe" opacity="0.85" />
              <circle cx="24" cy="28" r="2.8" fill="#fde68a" opacity="0.72" />
            </g>

            {/* Body & Antennae */}
            <ellipse cx="0" cy="4" rx="3.4" ry="15" fill="#312e81" />
            <circle cx="0" cy="-13" r="3.6" fill="#4c1d95" />
            <path d="M-1,-15 Q-10,-28 -16,-30" stroke="#4c1d95" strokeWidth="1.2" strokeLinecap="round" fill="none" />
            <path d="M1,-15 Q10,-28 16,-30" stroke="#4c1d95" strokeWidth="1.2" strokeLinecap="round" fill="none" />
            <circle cx="-16" cy="-30" r="1.8" fill="#fbbf24" />
            <circle cx="16" cy="-30" r="1.8" fill="#fbbf24" />
          </g>
        </g>

      </svg>

      {/* Subtle Floating Glass Captions */}
      <div className="bloom-pill bloom-pill-top">
        <span className="bloom-dot" />
        Gemini Powered Learning
      </div>
      <div className="bloom-pill bloom-pill-bottom">
        Learn · Improve · Achieve
      </div>
    </div>
  );
}
