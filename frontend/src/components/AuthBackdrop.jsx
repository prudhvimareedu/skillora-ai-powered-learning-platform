import React from 'react';

/**
 * Architectural editorial backdrop for the Skillora authentication split-screen.
 * Renders subtle layered paper/slate planes, fine drafting lines, compass arcs,
 * and registration marks that complement (never compete with) SkilloraFolioStage.
 */
export function AuthBackdrop() {
  return (
    <div className="auth-backdrop" aria-hidden="true">
      {/* Fine-grain print texture layer */}
      <div className="auth-grain" />

      {/* Layered architectural planes & drafting geometry */}
      <svg
        className="auth-arch-svg"
        viewBox="0 0 800 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Diagonal layered architectural sheet planes */}
        <polygon points="0,0 520,0 320,900 0,900" className="auth-plane-1" />
        <polygon points="560,0 800,0 800,620 420,900" className="auth-plane-2" />
        <rect x="-80" y="640" width="960" height="320" transform="rotate(-11 400 780)" className="auth-plane-3" />

        {/* Subtle drafting grid lines */}
        <g className="auth-draft-lines">
          <line x1="64" y1="0" x2="64" y2="900" />
          <line x1="220" y1="0" x2="220" y2="900" />
          <line x1="580" y1="0" x2="580" y2="900" />
          <line x1="736" y1="0" x2="736" y2="900" />
          <line x1="0" y1="120" x2="800" y2="120" />
          <line x1="0" y1="780" x2="800" y2="780" />
        </g>

        {/* Fine diagonal editorial guidelines */}
        <line x1="0" y1="860" x2="740" y2="0" className="auth-accent-line" />
        <line x1="120" y1="900" x2="800" y2="180" className="auth-accent-line-soft" />

        {/* Large subtle compass arcs framing the stage */}
        <circle cx="400" cy="450" r="360" className="auth-compass-arc" />
        <circle cx="400" cy="450" r="290" className="auth-compass-arc-inner" />

        {/* Subtle architectural corner registration marks */}
        <g className="auth-reg-marks">
          <path d="M54 120 H74 M64 110 V130" />
          <path d="M726 120 H746 M736 110 V130" />
          <path d="M54 780 H74 M64 770 V790" />
          <path d="M726 780 H746 M736 770 V790" />
        </g>
      </svg>

      {/* Directional studio lighting veil */}
      <div className="auth-light-veil" />
    </div>
  );
}
