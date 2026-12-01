import { useEffect, useState } from 'react';
import employeePortalService from '../../../services/employeePortalService';
import { playRing, unlockRingOnFirstInteraction } from '../../../utils/notificationRing';
import { refreshEmployeePush, registerEmployeePush } from '../utils/employeePush';

const POLL_MS = 30000;
const RING_MS = 6000; // a short ring; selfie reminders ring longer (see SelfieContext)

// The newest notification already seen on this device, so each one rings once (also across reloads and tabs)
const seenKey = (id) => `savitri_employee_notified_${id}`;
const readSeen = (id) => { try { const v = localStorage.getItem(seenKey(id)); return v === null ? null : Number(v) || 0; } catch { return null; } };
const saveSeen = (id, at) => { try { localStorage.setItem(seenKey(id), String(at)); } catch { /* storage unavailable */ } };

/**
 * Keeps the unread badge up to date and rings when a new notification arrives. Selfie notifications do not ring here
 * (SelfieContext rings for those from the live selfie status), except the login selfie, which it does not cover.
 * Fires 'employee-notifications-arrived' so an open list can reload.
 */
export default function useEmployeeNotifications(employeeId) {
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let alive = true;
    let memory = null; // used when storage is unavailable
    const load = () =>
      employeePortalService
        .notifications({ limit: 20 })
        .then((d) => {
          if (!alive) return;
          setUnread(d.unread || 0);
          const list = d.notifications || [];
          const at = (n) => new Date(n.createdAt).getTime();
          const newest = list.reduce((max, n) => Math.max(max, at(n)), 0);
          const seen = readSeen(employeeId) ?? memory;
          memory = Math.max(newest, seen || 0); // server times only, so a wrong device clock does not matter
          saveSeen(employeeId, memory);
          if (seen === null) return; // first visit on this device: nothing is "new" yet
          const fresh = list.filter((n) => at(n) > seen);
          if (!fresh.length) return;
          window.dispatchEvent(new Event('employee-notifications-arrived'));
          const rings = (n) => n.type === 'selfie_login_required' || !String(n.type || '').startsWith('selfie_');
          if (fresh.some((n) => !n.isRead && rings(n))) playRing({ maxMs: RING_MS });
        })
        .catch(() => {});

    unlockRingOnFirstInteraction();
    registerEmployeePush().catch(() => {});
    load();
    const poll = setInterval(load, POLL_MS);
    const onVisible = () => { if (document.visibilityState === 'visible') { load(); refreshEmployeePush().catch(() => {}); } };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('employee-notifications-changed', load);
    return () => {
      alive = false;
      clearInterval(poll);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('employee-notifications-changed', load);
    };
  }, [employeeId]);

  return unread;
}
