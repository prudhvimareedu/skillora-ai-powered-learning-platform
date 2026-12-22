import { useEffect, useRef } from 'react';
import { api } from '../services/api';

const IDLE_THRESHOLD_MS = 60_000;
const HEARTBEAT_INTERVAL_S = 30;

function getTabSessionKey() {
  let key = sessionStorage.getItem('skillora_activity_sid');
  if (!key) {
    key = `tab_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    sessionStorage.setItem('skillora_activity_sid', key);
  }
  return key;
}

/**
 * Tracks real active usage time for authenticated users.
 * Excludes idle periods (>60s without interaction), hidden tabs, and logged-out time.
 */
export function useActivityTracker(enabled) {
  const lastActivityRef = useRef(Date.now());
  const pendingSecondsRef = useRef(0);

  useEffect(() => {
    if (!enabled) return undefined;

    const markActive = () => {
      lastActivityRef.current = Date.now();
    };

    const events = ['mousemove', 'mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));

    const sessionKey = getTabSessionKey();

    const tick = setInterval(() => {
      const isVisible = document.visibilityState === 'visible';
      const isActive = Date.now() - lastActivityRef.current < IDLE_THRESHOLD_MS;
      if (isVisible && isActive) {
        pendingSecondsRef.current += 5;
      }
      if (pendingSecondsRef.current >= HEARTBEAT_INTERVAL_S) {
        const delta = pendingSecondsRef.current;
        pendingSecondsRef.current = 0;
        api.post('/api/dashboard/heartbeat', {
          client_session_key: sessionKey,
          delta_seconds: delta,
        }).catch(() => {});
      }
    }, 5000);

    const flush = () => {
      if (pendingSecondsRef.current > 0) {
        const delta = pendingSecondsRef.current;
        pendingSecondsRef.current = 0;
        api.post('/api/dashboard/heartbeat', {
          client_session_key: sessionKey,
          delta_seconds: delta,
        }).catch(() => {});
      }
    };
    window.addEventListener('beforeunload', flush);

    return () => {
      flush();
      clearInterval(tick);
      window.removeEventListener('beforeunload', flush);
      events.forEach((ev) => window.removeEventListener(ev, markActive));
    };
  }, [enabled]);
}
