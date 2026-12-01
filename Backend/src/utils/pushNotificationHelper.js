import { sendPushNotification } from '../services/firebaseAdmin.js';
import User from '../models/User.model.js';
import Seller from '../models/Seller.model.js';
import Captain from '../models/Captain.model.js';
import Employee from '../models/Employee.model.js';
import EmployeePushLog from '../models/EmployeePushLog.model.js';

/**
 * Send push notification to a Customer / User (SOP Standard)
 * @param {string} userId
 * @param {object} payload { title, body, data, icon }
 * @param {boolean} includeMobile
 */
export async function sendNotificationToUser(userId, payload, includeMobile = true) {
  try {
    if (!userId) return;
    const user = await User.findById(userId);
    if (!user) {
      console.warn(`[FCM User] User ${userId} not found for notification`);
      return;
    }

    let tokens = [];
    if (user.fcmTokens && user.fcmTokens.length > 0) {
      tokens = [...tokens, ...user.fcmTokens];
    }
    if (includeMobile && user.fcmTokenMobile && user.fcmTokenMobile.length > 0) {
      tokens = [...tokens, ...user.fcmTokenMobile];
    }

    const uniqueTokens = [...new Set(tokens)];
    if (uniqueTokens.length === 0) {
      console.log(`[FCM User] No FCM tokens registered for user: ${userId}`);
      return;
    }

    await sendPushNotification(uniqueTokens, payload);
  } catch (error) {
    console.error(`[FCM User Error] Failed to send notification to user ${userId}:`, error.message);
  }
}

/**
 * Send push notification to a Merchant / Seller (SOP Standard)
 * @param {string} sellerId
 * @param {object} payload { title, body, data, icon }
 * @param {boolean} includeMobile
 */
export async function sendNotificationToSeller(sellerId, payload, includeMobile = true) {
  try {
    if (!sellerId) return;
    const seller = await Seller.findById(sellerId);
    if (!seller) {
      console.warn(`[FCM Seller] Seller ${sellerId} not found for notification`);
      return;
    }

    let tokens = [];
    if (seller.fcmTokens && seller.fcmTokens.length > 0) {
      tokens = [...tokens, ...seller.fcmTokens];
    }
    if (includeMobile && seller.fcmTokenMobile && seller.fcmTokenMobile.length > 0) {
      tokens = [...tokens, ...seller.fcmTokenMobile];
    }

    const uniqueTokens = [...new Set(tokens)];
    if (uniqueTokens.length === 0) {
      console.log(`[FCM Seller] No FCM tokens registered for seller: ${sellerId}`);
      return;
    }

    await sendPushNotification(uniqueTokens, payload);
  } catch (error) {
    console.error(`[FCM Seller Error] Failed to send notification to seller ${sellerId}:`, error.message);
  }
}

/**
 * Send push notification to a Delivery Captain (SOP Standard)
 * @param {string} captainId
 * @param {object} payload { title, body, data, icon }
 * @param {boolean} includeMobile
 */
export async function sendNotificationToCaptain(captainId, payload, includeMobile = true) {
  try {
    if (!captainId) return;
    const captain = await Captain.findById(captainId);
    if (!captain) {
      console.warn(`[FCM Captain] Captain ${captainId} not found for notification`);
      return;
    }

    let tokens = [];
    if (captain.fcmTokens && captain.fcmTokens.length > 0) {
      tokens = [...tokens, ...captain.fcmTokens];
    }
    if (includeMobile && captain.fcmTokenMobile && captain.fcmTokenMobile.length > 0) {
      tokens = [...tokens, ...captain.fcmTokenMobile];
    }

    const uniqueTokens = [...new Set(tokens)];
    if (uniqueTokens.length === 0) {
      console.log(`[FCM Captain] No FCM tokens registered for captain: ${captainId}`);
      return;
    }

    await sendPushNotification(uniqueTokens, payload);
  } catch (error) {
    console.error(`[FCM Captain Error] Failed to send notification to captain ${captainId}:`, error.message);
  }
}

// FCM answers that mean the device registration is gone for good
const DEAD_TOKEN = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token']);
// FCM answers worth trying again
const TRANSIENT = new Set(['messaging/internal-error', 'messaging/server-unavailable', 'messaging/unknown-error', 'messaging/message-rate-exceeded', 'app/network-error', 'send-failed']);
const RETRY_DELAYS_MS = [5000, 30000];
const pause = (ms) => new Promise((r) => { setTimeout(r, ms).unref?.(); });

/**
 * Send a push notification to an Employee's registered devices (web FCM), so it reaches them while the app is in the
 * background or closed. Temporary failures are retried, dead device registrations are removed, and each send is
 * recorded in EmployeePushLog. "ACCEPTED" means FCM took the message; the phone can still delay or block it.
 * Never throws. Returns the log entry, or null when nothing was attempted.
 */
export async function sendNotificationToEmployee(employeeId, payload, { retryDelaysMs = RETRY_DELAYS_MS } = {}) {
  try {
    if (!employeeId) return null;
    const emp = await Employee.findById(employeeId).select('+fcmTokens employmentStatus');
    if (!emp || ['Inactive', 'Terminated'].includes(emp.employmentStatus)) return null;
    let pending = [...new Set((emp.fcmTokens || []).filter(Boolean))];
    const entry = { employee: emp._id, type: payload.data?.type || '', title: payload.title || '', devices: pending.length, accepted: 0, failed: 0, removed: 0, attempts: 0, errorCodes: [] };
    const errors = new Set();
    const dead = [];
    let notConfigured = false;

    while (pending.length) {
      entry.attempts += 1;
      // eslint-disable-next-line no-await-in-loop
      const res = await sendPushNotification(pending, payload);
      if (res.mock) { notConfigured = true; entry.failed = pending.length; break; }
      const retry = [];
      pending.forEach((token, i) => {
        const r = res.responses?.[i];
        if (r?.success) { entry.accepted += 1; return; }
        const code = r?.error?.code || 'send-failed';
        errors.add(code);
        if (DEAD_TOKEN.has(code)) dead.push(token);
        else if (TRANSIENT.has(code)) retry.push(token);
        else entry.failed += 1;
      });
      pending = retry;
      if (!pending.length) break;
      if (entry.attempts > retryDelaysMs.length) { entry.failed += pending.length; break; }
      // eslint-disable-next-line no-await-in-loop
      await pause(retryDelaysMs[entry.attempts - 1]);
    }

    if (dead.length) {
      await Employee.updateOne({ _id: emp._id }, { $pull: { fcmTokens: { $in: dead } } });
      entry.removed = dead.length;
    }
    entry.errorCodes = [...errors];
    if (!entry.devices) entry.status = 'NO_DEVICE';
    else if (notConfigured) entry.status = 'NOT_CONFIGURED';
    else if (entry.accepted === entry.devices) entry.status = 'ACCEPTED';
    else entry.status = entry.accepted ? 'PARTIAL' : 'FAILED';

    if (notConfigured) console.error('[FCM Employee] Firebase is not configured on this server: the push was NOT sent.');
    else if (entry.status === 'FAILED' || entry.status === 'PARTIAL') console.warn(`[FCM Employee] ${entry.status} for ${employeeId}: ${entry.errorCodes.join(', ')}`);
    await EmployeePushLog.create(entry).catch((err) => console.warn('[FCM Employee] could not record the send:', err.message));
    return entry;
  } catch (error) {
    console.error(`[FCM Employee Error] Failed to send notification to employee ${employeeId}:`, error.message);
    return null;
  }
}

/** Signs every device of an employee out of push (password change or reset). */
export const clearEmployeePushTokens = (employeeId) => Employee.updateOne({ _id: employeeId }, { $set: { fcmTokens: [] } });

export default {
  sendNotificationToUser,
  sendNotificationToSeller,
  sendNotificationToCaptain,
};
