import { initializeApp, getApps } from 'firebase/app';
import { getMessaging, getToken, onMessage, isSupported } from 'firebase/messaging';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyCTPH6aJv5ZVqJZvhzyoHq7ug5Vm-d-a18',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'swdms-681e9.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'swdms-681e9',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'swdms-681e9.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '990297902089',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:990297902089:web:e4bbb9309555826d8cbcd8',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-B8BWS8KVNV',
};

let app = null;
let messaging = null;
const waiting = new Set(); // callbacks for when messaging becomes available

/**
 * The messaging instance, or null when this browser does not support it. The answer "no" is not remembered: it can be
 * temporary (storage busy, cookies just allowed), so every call checks again.
 */
const getMessagingIfSupported = async () => {
  if (messaging) return messaging;
  if (!app || typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    if (!(await isSupported())) return null;
    if (!messaging) {
      messaging = getMessaging(app);
      waiting.forEach((cb) => cb(messaging));
      waiting.clear();
    }
    return messaging;
  } catch {
    return null;
  }
};

/** Calls back once with the messaging instance: now, or as soon as a later check succeeds. */
const onMessagingReady = (cb) => {
  if (messaging) cb(messaging);
  else waiting.add(cb);
};

try {
  if (getApps().length === 0) {
    app = initializeApp(firebaseConfig);
  } else {
    app = getApps()[0];
  }

  // Check if browser environment supports FCM service workers
  getMessagingIfSupported();
} catch (err) {
  console.warn('[Firebase Init Warning]:', err.message);
}

export { app, messaging, getMessagingIfSupported, onMessagingReady, getToken, onMessage };
export default app;
