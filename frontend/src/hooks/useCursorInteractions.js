import { useEffect } from 'react';

/**
 * Lightweight delegated cursor spotlight tracker for cards and interactive surfaces.
 * Updates CSS variables (--mx, --my) only on desktop fine-pointer devices.
 */
export function useCursorInteractions() {
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const finePointer = window.matchMedia?.('(pointer: fine)').matches;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!finePointer || reduced) return undefined;

    let rafId = null;
    let lastEvent = null;

    const handleMove = (e) => {
      lastEvent = e;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        if (!lastEvent) return;
        const target = lastEvent.target?.closest?.('.card-interactive, .spotlight-card, .btn-primary');
        if (!target) return;
        const rect = target.getBoundingClientRect();
        target.style.setProperty('--mx', `${lastEvent.clientX - rect.left}px`);
        target.style.setProperty('--my', `${lastEvent.clientY - rect.top}px`);
      });
    };

    document.addEventListener('pointermove', handleMove, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('pointermove', handleMove);
    };
  }, []);
}
