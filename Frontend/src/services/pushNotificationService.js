import { getMessagingIfSupported, onMessagingReady, getToken, onMessage } from '../firebase';
import { browserEnvironment, missingPushFeatures, storageProblem } from '../utils/pushSupport';
import { getBaseApiUrl } from './api';

const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY || 'BHuEE0Ix49FxOXd4U9GC_n4UAwk6_B3giHUnp0jQ7AkX5xLZkdO_eSjgSjdpupyeY2H3cTQlfJrbjsN2okzwWFg';
const API_URL = getBaseApiUrl();

/**
 * Register background service worker for FCM (SOP Step 5)
 */
export async function registerServiceWorker() {
  if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
        scope: '/',
      });
      console.log('✅ [FCM] Service Worker registered successfully:', registration.scope);
      return registration;
    } catch (error) {
      console.warn('⚠️ [FCM] Service Worker registration info:', error.message);
      return null;
    }
  } else {
    console.warn('⚠️ [FCM] Service Workers are not supported in this browser environment');
    return null;
  }
}

/**
 * Request notification permission from the user
 */
export async function requestNotificationPermission() {
  if (typeof window !== 'undefined' && 'Notification' in window) {
    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        console.log('✅ [FCM] Notification permission granted');
        return true;
      } else {
        console.log('❌ [FCM] Notification permission status:', permission);
        return false;
      }
    } catch (err) {
      console.warn('[FCM Permission Error]:', err.message);
      return false;
    }
  }
  return false;
}

/** A failed step of push setup. stage: 'browser' | 'worker' | 'token' */
export class PushSetupError extends Error {
  constructor(stage, code, message) {
    super(message);
    this.name = 'PushSetupError';
    this.stage = stage;
    this.code = code;
  }
}

const asSetupError = (stage) => (err) => {
  if (err instanceof PushSetupError) throw err;
  throw new PushSetupError(stage, err?.code || err?.name || 'unknown-error', err?.message || String(err));
};

// A first subscription can take well over half a minute in a new browser, so this limit is generous
const TOKEN_LIMIT_SECONDS = 90;

// without a limit a step that never answers would leave the app waiting for ever, with nothing to show
const within = (promise, seconds, stage, what) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new PushSetupError(stage, 'timeout', `${what} did not finish within ${seconds} seconds.`);
      err.late = promise; // the step may still succeed: the caller can pick it up then
      reject(err);
    }, seconds * 1000);
    promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });

/** Explains why push cannot work in this browser: what is missing, and whether it is an app's built-in browser. */
export function unsupportedError(missing = missingPushFeatures()) {
  const env = browserEnvironment();
  const what = missing.length ? `Missing: ${missing.join(', ')}.` : 'Firebase reports that this browser is not supported.';
  return new PushSetupError('browser', env.webview ? 'android-webview' : 'messaging/unsupported-browser', `Running in ${env.name}. ${what}`);
}

/**
 * Get FCM Token using VAPID key and Service Worker registration. Throws a PushSetupError saying which step failed.
 */
export async function getFCMTokenOrThrow() {
  const messaging = await within(getMessagingIfSupported(), 15, 'browser', 'Checking this browser');
  if (!messaging) {
    const missing = missingPushFeatures();
    const storage = window.indexedDB ? await storageProblem() : '';
    if (storage) missing.push(`working browser storage (IndexedDB: ${storage})`);
    throw unsupportedError(missing);
  }

  const registration = await within(navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' }), 20, 'worker', 'Registering the service worker').catch(asSetupError('worker'));
  await within(registration.update(), 10, 'worker', 'Checking for a newer service worker').catch(() => {});
  // on the very first visit the worker is still installing, and a token cannot be issued until it is active
  await within(navigator.serviceWorker.ready, 20, 'worker', 'Starting the service worker').catch(asSetupError('worker'));

  const token = await within(getToken(messaging, { vapidKey: VAPID_KEY, serviceWorkerRegistration: registration }), TOKEN_LIMIT_SECONDS, 'token', 'Getting the push token').catch(asSetupError('token'));
  if (!token) throw new PushSetupError('token', 'empty-token', 'Firebase returned no token.');
  console.log('✅ [FCM] Token obtained successfully');
  return token;
}

/**
 * Same, but answers null when a token cannot be obtained (the reason goes to the console)
 */
export async function getFCMToken() {
  try {
    return await getFCMTokenOrThrow();
  } catch (error) {
    console.warn('ℹ️ [FCM Token Info]:', error.code, error.message);
    return null;
  }
}

/**
 * Get active auth token from localStorage across user, seller, captain, or admin
 */
const getActiveAuthToken = (preferredRole) => {
  if (preferredRole === 'seller') {
    return localStorage.getItem('seller_token') || localStorage.getItem('token');
  }
  if (preferredRole === 'captain') {
    return localStorage.getItem('captain_token') || localStorage.getItem('token');
  }
  if (preferredRole === 'admin') {
    return localStorage.getItem('admin_token') || localStorage.getItem('token');
  }
  return localStorage.getItem('token') || localStorage.getItem('user_token') || localStorage.getItem('seller_token') || localStorage.getItem('captain_token');
};

/**
 * Register FCM token with the backend database (SOP Step 5)
 * @param {boolean} forceUpdate
 * @param {string} role 'user' | 'seller' | 'captain'
 */
export async function registerFCMToken(forceUpdate = false, role = 'user') {
  try {
    const storageKey = `fcm_token_${role}_web`;
    const savedToken = localStorage.getItem(storageKey);
    if (savedToken && !forceUpdate) {
      return savedToken;
    }

    const hasPermission = await requestNotificationPermission();
    if (!hasPermission) {
      return null;
    }

    const token = await getFCMToken();
    if (!token) {
      // In dummy mode or unsupported environment
      return null;
    }

    const authToken = getActiveAuthToken(role);
    if (!authToken) {
      console.log('[FCM] No auth token present yet. Token will be saved upon login.');
      return token;
    }

    const response = await fetch(`${API_URL}/fcm-tokens/save`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        token,
        platform: 'web',
      }),
    });

    if (response.ok) {
      localStorage.setItem(storageKey, token);
      console.log(`✅ [FCM] Token successfully registered with backend for ${role}`);
      return token;
    }
  } catch (error) {
    console.warn('[FCM Registration Error]:', error.message);
  }
  return null;
}

/**
 * Remove FCM token on logout
 */
export async function removeFCMToken(role = 'user') {
  try {
    const storageKey = `fcm_token_${role}_web`;
    const token = localStorage.getItem(storageKey);
    const authToken = getActiveAuthToken(role);

    if (token && authToken) {
      await fetch(`${API_URL}/fcm-tokens/remove`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          token,
          platform: 'web',
        }),
      }).catch(() => {});
    }
    localStorage.removeItem(storageKey);
  } catch (e) {}
}

/**
 * Employee notifications while the app is open. Android Chrome refuses `new Notification()`, so the service worker shows
 * it. Same options as the background handler in firebase-messaging-sw.js: keep the two alike.
 */
function showEmployeeNotification(title, body, icon, data = {}) {
  // every open tab receives the message: only a visible one shows it
  if (!('serviceWorker' in navigator) || document.visibilityState !== 'visible') return;
  const options = { body, icon, badge: icon, data };
  if (/^(selfie_(due|overdue|login_required|missed)|push_test)$/.test(String(data.type || ''))) {
    Object.assign(options, { tag: 'selfie-reminder', renotify: true, requireInteraction: true, vibrate: [400, 200, 400, 200, 800] });
  } else {
    options.vibrate = [200, 100, 200];
    if (data.notificationId) options.tag = data.notificationId;
  }
  navigator.serviceWorker.ready
    .then((registration) => registration.showNotification(title, options))
    .catch((err) => console.warn('[FCM] Could not show the notification:', err.message));
}

/**
 * Setup foreground notification handler (SOP Step 5)
 */
export function setupForegroundNotificationHandler(customHandler) {
  onMessagingReady((messaging) => {
    onMessage(messaging, (payload) => {
      console.log('📬 [FCM] Foreground message received:', payload);

      const title = payload.notification?.title || payload.data?.title || 'Savitri Notification';
      const body = payload.notification?.body || payload.data?.body || '';
      const icon = payload.notification?.icon || payload.data?.icon || '/LogoSavitri.png';

      // If browser permission is granted, display rich desktop notification
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        if (String(payload.data?.link || '').startsWith('/employee/')) {
          showEmployeeNotification(title, body, icon, payload.data);
        } else {
          try {
            new Notification(title, {
              body,
              icon,
              data: payload.data,
            });
          } catch (e) {}
        }
      }

      if (typeof customHandler === 'function') {
        customHandler(payload);
      }
    });
  });
}

/**
 * Initialize push notifications globally on app mount
 */
export async function initializePushNotifications() {
  try {
    await registerServiceWorker();
  } catch (error) {
    console.warn('[FCM Init Warning]:', error.message);
  }
}

export default {
  initializePushNotifications,
  registerFCMToken,
  removeFCMToken,
  setupForegroundNotificationHandler,
  requestNotificationPermission,
  getFCMToken,
};
