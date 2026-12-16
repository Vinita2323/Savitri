import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import employeePortalService from '../../../services/employeePortalService';
import { playRing, stopRing, unlockRingOnFirstInteraction } from '../../../utils/notificationRing';

// The reminder that last rang on this device (kept for the browser session), so each reminder rings once, not on every check
const RUNG_KEY = 'savitri_selfie_rung';
const readRung = () => { try { return sessionStorage.getItem(RUNG_KEY) || ''; } catch { return ''; } };
const saveRung = (k) => { try { sessionStorage.setItem(RUNG_KEY, k); } catch { /* storage unavailable */ } };

const SelfieContext = createContext(null);

/**
 * Today's selfie-verification status for the signed-in employee. The server decides everything (what is due, when it is
 * missed); this only refreshes it often, when the tab becomes visible again, and right after a selfie is sent.
 */
export const SelfieProvider = ({ children }) => {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [, setTick] = useState(0);
  const offset = useRef(0); // server clock minus this device's clock
  const rung = useRef(readRung());
  const ringing = useRef(false); // true after a selfie reminder started the ring

  const refresh = useCallback(async () => {
    try {
      const d = await employeePortalService.selfieStatus();
      offset.current = d.now ? new Date(d.now).getTime() - Date.now() : 0;
      setStatus(d);
      setError('');
    } catch (e) {
      setError(e.message || 'Could not check your selfie status.');
    } finally {
      setLoaded(true);
    }
  }, []);

  // Ring (the captain's notification sound) when a periodic selfie reaches its due time, or was missed and can still be
  // taken; stop when done. Not in the 15 minutes before it is due ("Due soon" is a quiet notice only), and not for the
  // login selfie: that screen already opens the camera full screen.
  useEffect(() => {
    if (!status) return;
    const actionable = Boolean(status.required && status.canCapture && !status.loginRequired && ['OVERDUE', 'MISSED'].includes(status.currentStatus));
    if (!actionable) {
      // stop only a ring this reminder started, so a ring for another notification is not cut off
      if (ringing.current) { ringing.current = false; stopRing(); }
      return;
    }
    const key = `${status.currentStatus}|${status.nextDueAt || ''}`;
    if (key === rung.current) return;
    rung.current = key;
    saveRung(key);
    ringing.current = true;
    playRing();
  }, [status]);

  useEffect(() => {
    unlockRingOnFirstInteraction();
    const onStop = () => stopRing();
    window.addEventListener('employee-selfie-ring-stop', onStop);
    return () => { window.removeEventListener('employee-selfie-ring-stop', onStop); stopRing(); };
  }, []);

  useEffect(() => {
    refresh();
    const poll = setInterval(refresh, 30000);
    const tick = setInterval(() => setTick((n) => n + 1), 15000); // keeps "due in 12 min" fresh
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('employee-selfie-changed', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(poll); clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('employee-selfie-changed', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [refresh]);

  const nowMs = useCallback(() => Date.now() + offset.current, []);
  const needsAction = Boolean(status?.required && status?.canCapture && (status.loginRequired || status.currentStatus === 'OVERDUE'));
  const value = useMemo(() => ({ status, error, loaded, refresh, nowMs, needsAction }), [status, error, loaded, refresh, nowMs, needsAction]);
  return <SelfieContext.Provider value={value}>{children}</SelfieContext.Provider>;
};

export const useSelfie = () => {
  const ctx = useContext(SelfieContext);
  if (!ctx) throw new Error('useSelfie must be used inside SelfieProvider');
  return ctx;
};
