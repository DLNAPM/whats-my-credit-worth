import React, { useEffect, useRef, useState, useCallback } from 'react';
import { AlertTriangleIcon } from './ui/Icons';

export const AUTO_LOGOFF_STORAGE_KEY = 'wmcw_auto_logged_off';
const WARNING_DURATION_SECONDS = 120; // 2 minutes
const WARNING_DURATION_MS = WARNING_DURATION_SECONDS * 1000;

interface InactivityGuardProps {
  /** Configured minutes of inactivity before displaying the 2-minute logoff notice. */
  timeoutMinutes: number;
  /** Called when the 2-minute notice expires without user confirmation or when clicking Log Off Now. */
  onAutoLogout: () => Promise<void> | void;
}

const formatCountdown = (totalSeconds: number): string => {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const InactivityGuard: React.FC<InactivityGuardProps> = ({
  timeoutMinutes,
  onAutoLogout,
}) => {
  const [isWarningOpen, setIsWarningOpen] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(WARNING_DURATION_SECONDS);

  const lastActivityRef = useRef<number>(Date.now());
  const isWarningOpenRef = useRef<boolean>(false);
  const warningDeadlineRef = useRef<number>(0);
  const isLoggingOutRef = useRef<boolean>(false);
  const okButtonRef = useRef<HTMLButtonElement>(null);
  const onAutoLogoutRef = useRef(onAutoLogout);

  useEffect(() => {
    onAutoLogoutRef.current = onAutoLogout;
  }, [onAutoLogout]);

  const safeTimeoutMinutes = Math.max(1, Math.round(timeoutMinutes || 15));
  const idleThresholdMs = safeTimeoutMinutes * 60 * 1000;

  const resetTimer = useCallback(() => {
    lastActivityRef.current = Date.now();
    isWarningOpenRef.current = false;
    warningDeadlineRef.current = 0;
    isLoggingOutRef.current = false;
    setIsWarningOpen(false);
    setRemainingSeconds(WARNING_DURATION_SECONDS);
  }, []);

  const triggerAutoLogout = useCallback(async (markAsAutoLogoff: boolean) => {
    if (isLoggingOutRef.current) return;
    isLoggingOutRef.current = true;
    isWarningOpenRef.current = false;
    warningDeadlineRef.current = 0;
    setIsWarningOpen(false);

    if (markAsAutoLogoff) {
      try {
        sessionStorage.setItem(
          AUTO_LOGOFF_STORAGE_KEY,
          JSON.stringify({ minutes: safeTimeoutMinutes, at: Date.now() })
        );
      } catch {
        // Ignore storage errors in restricted contexts
      }
    }

    await onAutoLogoutRef.current();
  }, [safeTimeoutMinutes]);

  // Reset idle clock whenever the configured timeout changes
  useEffect(() => {
    resetTimer();
  }, [safeTimeoutMinutes, resetTimer]);

  // Focus the OK button when the logoff notice appears for immediate keyboard confirmation
  useEffect(() => {
    if (isWarningOpen) {
      okButtonRef.current?.focus();
    }
  }, [isWarningOpen]);

  // Track user interactions across the app and evaluate inactivity wall-clock thresholds
  useEffect(() => {
    let lastRecordedEvent = 0;

    const handleUserActivity = () => {
      // Once the 2-minute logoff notice is open, require an explicit click on OK to reset
      if (isWarningOpenRef.current || isLoggingOutRef.current) return;
      const now = Date.now();
      if (now - lastRecordedEvent >= 500) {
        lastRecordedEvent = now;
        lastActivityRef.current = now;
      }
    };

    const evaluateTimers = () => {
      if (isLoggingOutRef.current) return;
      const now = Date.now();

      if (!isWarningOpenRef.current) {
        if (now - lastActivityRef.current >= idleThresholdMs) {
          isWarningOpenRef.current = true;
          warningDeadlineRef.current = now + WARNING_DURATION_MS;
          setRemainingSeconds(WARNING_DURATION_SECONDS);
          setIsWarningOpen(true);
        }
      } else {
        const remainingMs = warningDeadlineRef.current - now;
        if (remainingMs <= 0) {
          void triggerAutoLogout(true);
        } else {
          setRemainingSeconds(Math.max(1, Math.ceil(remainingMs / 1000)));
        }
      }
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'wheel',
      'scroll',
      'click',
      'pointerdown',
    ];

    activityEvents.forEach((evt) => {
      window.addEventListener(evt, handleUserActivity, { passive: true });
    });

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        evaluateTimers();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const intervalId = window.setInterval(evaluateTimers, 1000);

    return () => {
      activityEvents.forEach((evt) => {
        window.removeEventListener(evt, handleUserActivity);
      });
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.clearInterval(intervalId);
    };
  }, [idleThresholdMs, triggerAutoLogout]);

  if (!isWarningOpen) return null;

  const progressPct = Math.max(
    0,
    Math.min(100, (remainingSeconds / WARNING_DURATION_SECONDS) * 100)
  );

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-fade-in"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="inactivity-notice-title"
      aria-describedby="inactivity-notice-description"
    >
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-2xl border border-gray-200 dark:border-gray-700 max-w-md w-full overflow-hidden">
        <div className="p-6 space-y-5">
          {/* Header */}
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <AlertTriangleIcon className="w-6 h-6" />
            </div>
            <div>
              <h2
                id="inactivity-notice-title"
                className="text-lg font-bold text-gray-900 dark:text-white"
              >
                Inactivity Log Off Notice
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                Inactive for {safeTimeoutMinutes}{' '}
                {safeTimeoutMinutes === 1 ? 'minute' : 'minutes'}
              </p>
            </div>
          </div>

          {/* Countdown Box */}
          <div className="bg-gray-50 dark:bg-gray-800/80 border border-gray-200 dark:border-gray-700 rounded-xl p-4 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">
                Automatic log off in
              </span>
              <span
                className={`text-2xl font-bold font-mono tabular-nums ${
                  remainingSeconds <= 30
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-brand-primary dark:text-blue-400'
                }`}
              >
                {formatCountdown(remainingSeconds)}
              </span>
            </div>
            <div className="w-full h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-1000 ease-linear rounded-full ${
                  remainingSeconds <= 30 ? 'bg-rose-600' : 'bg-brand-primary'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Explicit Warning Copy */}
          <div
            id="inactivity-notice-description"
            className="space-y-2 text-sm text-gray-700 dark:text-gray-300 leading-relaxed"
          >
            <p>
              If you don&apos;t interact with the App in{' '}
              <strong className="text-gray-900 dark:text-white">2 minutes</strong>, the App will
              automatically log you off and{' '}
              <strong className="text-rose-700 dark:text-rose-400">
                all unsaved activity will be lost when logged off
              </strong>
              .
            </p>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Click <strong>OK</strong> to reset the inactivity timer and continue your session.
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="px-6 py-4 bg-gray-50 dark:bg-gray-800/70 border-t border-gray-200 dark:border-gray-700 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => void triggerAutoLogout(false)}
            className="px-4 py-2 text-xs font-semibold text-gray-600 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Log Off Now
          </button>
          <button
            ref={okButtonRef}
            type="button"
            onClick={resetTimer}
            className="px-6 py-2 text-sm font-bold text-white bg-brand-primary hover:bg-brand-secondary rounded-lg shadow-sm transition-colors whitespace-nowrap shrink-0 focus:outline-none focus:ring-2 focus:ring-brand-primary focus:ring-offset-2 dark:focus:ring-offset-gray-900"
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
};

export default InactivityGuard;
