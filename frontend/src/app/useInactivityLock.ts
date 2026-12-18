import { useEffect, useRef } from "react";

interface UseInactivityLockOptions {
  enabled: boolean;
  timeoutSec: number;
  onLock: () => void;
}

/**
 * Locks an authenticated shared-phone session after `timeoutSec` without user input.
 * Cleans up event listeners and timers cleanly on unmount, logout, or lock.
 */
export function useInactivityLock({
  enabled,
  timeoutSec,
  onLock,
}: UseInactivityLockOptions): void {
  const onLockRef = useRef(onLock);
  onLockRef.current = onLock;

  useEffect(() => {
    if (!enabled || typeof window === "undefined") {
      return;
    }
    const safeMs = Math.max(30, timeoutSec) * 1000;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const resetTimer = () => {
      if (timerId !== null) {
        clearTimeout(timerId);
      }
      timerId = setTimeout(() => {
        onLockRef.current();
      }, safeMs);
    };

    const events: Array<keyof WindowEventMap> = [
      "pointerdown",
      "keydown",
      "touchstart",
      "scroll",
    ];
    for (const ev of events) {
      window.addEventListener(ev, resetTimer, { passive: true });
    }
    resetTimer();

    return () => {
      if (timerId !== null) {
        clearTimeout(timerId);
      }
      for (const ev of events) {
        window.removeEventListener(ev, resetTimer);
      }
    };
  }, [enabled, timeoutSec]);
}
