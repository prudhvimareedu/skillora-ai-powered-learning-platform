import React, { useEffect, useState } from 'react';

export function CountUp({ value, duration = 600, decimals = 0, prefix = '', suffix = '' }) {
  const numeric = Number(value) || 0;
  const [display, setDisplay] = useState(numeric);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
        document.documentElement.getAttribute('data-reduced-motion') === 'true');
    if (prefersReduced || numeric === 0) {
      setDisplay(numeric);
      return undefined;
    }

    let frameId;
    const startTime = performance.now();
    const step = (now) => {
      const progress = Math.max(0, Math.min(1, (now - startTime) / duration));
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(numeric * eased);
      if (progress < 1) frameId = requestAnimationFrame(step);
      else setDisplay(numeric);
    };
    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [numeric, duration]);

  return (
    <>
      {prefix}
      {decimals > 0 ? display.toFixed(decimals) : Math.round(display).toLocaleString()}
      {suffix}
    </>
  );
}
