import React, { useRef, useState } from 'react';

const LETTERS = ['S', 'K', 'I', 'L', 'L', 'O', 'R', 'A'];

const FOLIO_PAGES = [
  {
    id: 'learn',
    num: '01',
    title: 'Learn',
    kicker: 'AI Chat & Summaries',
    heading: 'Turn complex ideas into crisp mental models.',
    detail: 'Ask follow-ups, attach study notes, and distill long readings without losing nuance.',
    metricLabel: 'Focus',
    metricValue: 'Deep clarity',
    accent: 'primary',
    preview: (
      <div className="folio-mini-preview">
        <div className="folio-line folio-line-short" />
        <div className="folio-bubble-user">Explain dynamic programming simply.</div>
        <div className="folio-bubble-ai">
          Break a big problem into overlapping subproblems, store each result once, and build up from the base case.
        </div>
        <div className="folio-line folio-line-mid" />
      </div>
    ),
  },
  {
    id: 'improve',
    num: '02',
    title: 'Improve',
    kicker: 'Resume & Writing Lab',
    heading: 'Sharpen every bullet point with honest feedback.',
    detail: 'Upload PDF or DOCX resumes for structured ATS keyword review and sentence-level rewrites.',
    metricLabel: 'Review',
    metricValue: 'Actionable edits',
    accent: 'secondary',
    preview: (
      <div className="folio-mini-preview">
        <div className="folio-score-row">
          <div>
            <div className="folio-mini-label">Resume Clarity</div>
            <div className="folio-mini-score">Strong Draft</div>
          </div>
          <div className="folio-meter">
            <span className="folio-meter-fill" />
          </div>
        </div>
        <div className="folio-diff-old">“Worked on backend APIs.”</div>
        <div className="folio-diff-new">“Designed FastAPI endpoints reducing latency by 38%.”</div>
      </div>
    ),
  },
  {
    id: 'achieve',
    num: '03',
    title: 'Achieve',
    kicker: 'Interview Studio',
    heading: 'Walk into every interview composed and prepared.',
    detail: 'Practice role-specific questions one turn at a time with structured rubric evaluations.',
    metricLabel: 'Outcome',
    metricValue: 'Ready to perform',
    accent: 'gold',
    preview: (
      <div className="folio-mini-preview">
        <div className="folio-mini-label">Mock Interview · Medium</div>
        <div className="folio-q">“How would you handle rate limiting across distributed API servers?”</div>
        <div className="folio-tags">
          <span>Clear structure</span>
          <span>Trade-offs noted</span>
        </div>
      </div>
    ),
  },
];

/**
 * Original Skillora Identity Experience — Interactive Layered Folio Deck.
 * Tactile fanned pages representing Learn, Improve, and Achieve beneath a kinetic
 * tracking-compressing SKILLORA masthead. Zero butterflies, animals, brains, or node graphs.
 */
export function SkilloraFolioStage({ variant = 'hero', compact = false }) {
  const [activeIndex, setActiveIndex] = useState(1);
  const [hoverShift, setHoverShift] = useState({ x: 0, y: 0 });
  const stageRef = useRef(null);

  const handlePointerMove = (e) => {
    if (
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
      document.documentElement.getAttribute('data-reduced-motion') === 'true'
    ) {
      return;
    }
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setHoverShift({ x: nx * 8, y: ny * 6 });
  };

  const resetPointer = () => setHoverShift({ x: 0, y: 0 });

  const activePage = FOLIO_PAGES[activeIndex];

  return (
    <div
      ref={stageRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={resetPointer}
      className={`folio-stage ${variant === 'auth' ? 'folio-stage-auth' : ''} ${compact ? 'folio-stage-compact' : ''}`}
      aria-label="Skillora — Learn. Improve. Achieve."
    >
      {/* Kinetic Masthead Wordmark */}
      <div className="folio-masthead">
        <div className="folio-kicker-row">
          <span className="folio-hairline" />
          <span className="folio-edition">AI Learning Workspace</span>
          <span className="folio-hairline" />
        </div>

        <div className="folio-wordmark" aria-label="SKILLORA">
          {LETTERS.map((ch, i) => (
            <span
              key={`${ch}-${i}`}
              className="folio-char"
              style={{ animationDelay: `${0.08 + i * 0.055}s` }}
            >
              {ch}
            </span>
          ))}
          <span className="folio-dot" aria-hidden="true">.</span>
        </div>

        <div className="folio-tagline">
          <span>Learn.</span>
          <span>Improve.</span>
          <span>Achieve.</span>
        </div>
      </div>

      {/* Interactive Layered Folio Card Deck (Desktop & Tablet) */}
      {!compact && (
        <>
          <div
            className="folio-deck"
            style={{
              transform: `translate3d(${hoverShift.x * 0.6}px, ${hoverShift.y * 0.5}px, 0)`,
            }}
            role="tablist"
            aria-label="Skillora learning stages"
          >
            {FOLIO_PAGES.map((page, idx) => {
              const offset = idx - activeIndex;
              const isActive = idx === activeIndex;
              const translateX = offset * 46;
              const translateY = isActive ? -4 : Math.abs(offset) * 14;
              const rotate = offset * 5;
              const scale = isActive ? 1 : 0.9;
              const zIndex = isActive ? 5 : 3 - Math.abs(offset);

              return (
                <button
                  key={page.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onFocus={() => setActiveIndex(idx)}
                  onClick={() => setActiveIndex(idx)}
                  className={`folio-card-slot ${isActive ? 'is-front' : ''}`}
                  style={{
                    zIndex,
                    transform: `translate3d(${translateX}px, ${translateY}px, 0) rotate(${rotate}deg) scale(${scale})`,
                  }}
                >
                  <div className={`folio-card-body folio-accent-${page.accent} folio-anim-${idx + 1} ${isActive ? 'is-front' : ''}`}>
                    <div className="folio-card-top">
                      <span className="folio-card-num">{page.num}</span>
                      <span className="folio-card-kicker">{page.kicker}</span>
                    </div>
                    <div className="folio-card-title">{page.title}</div>
                    <p className="folio-card-heading">{page.heading}</p>
                    {page.preview}
                    <div className="folio-card-foot">
                      <span>{page.metricLabel}</span>
                      <strong>{page.metricValue}</strong>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Interactive Chapter Selector Tabs */}
          <div className="folio-chapters">
            {FOLIO_PAGES.map((page, idx) => (
              <button
                key={page.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`folio-chapter-btn ${activeIndex === idx ? 'active' : ''}`}
              >
                <span className="folio-chapter-num">{page.num}</span>
                <span>{page.title}</span>
              </button>
            ))}
          </div>

          <p className="folio-caption" key={activePage.id}>
            {activePage.detail}
          </p>
        </>
      )}
    </div>
  );
}
