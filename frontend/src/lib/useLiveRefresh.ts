import { useEffect, useRef } from 'react';

/** Refreshes visible dashboard data on a short interval and when the tab returns to focus. */
export function useLiveRefresh(refresh: () => void | Promise<void>, intervalMs = 10_000): void {
  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useEffect(() => {
    let running = false;
    const tick = () => {
      if (running || document.visibilityState === 'hidden') return;
      running = true;
      void Promise.resolve(refreshRef.current()).finally(() => {
        running = false;
      });
    };
    const timer = window.setInterval(tick, intervalMs);
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('online', tick);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('online', tick);
    };
  }, [intervalMs]);
}
