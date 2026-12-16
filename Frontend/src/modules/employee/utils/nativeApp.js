/**
 * Connection to the Android app (APK) that shows this portal in a WebView. A WebView cannot receive web push, so the app
 * gets an FCM token of its own and hands it to the page. The agreement with the app is in docs/ANDROID_APP_PUSH.md.
 */
const NAME = 'SavitriApp';

let token = null;
const listeners = new Set();

const accept = (value) => {
  const t = typeof value === 'string' ? value.trim() : '';
  if (t.length < 20 || t.length > 4096 || /\s/.test(t)) return false;
  const changed = t !== token;
  token = t;
  if (changed) listeners.forEach((cb) => cb(t));
  return true;
};

if (typeof window !== 'undefined') {
  // the app calls this whenever it has a token (also after Firebase replaced it)
  window.savitriSetPushToken = accept;
  // and leaves it here when it was ready before this page had loaded
  accept(window.savitriPushToken);
}

/** Calls back whenever the app hands over a new token. */
export const onNativeToken = (cb) => { listeners.add(cb); return () => listeners.delete(cb); };

/** The token the app has handed over so far, or null. */
export const nativeToken = () => {
  if (!token && typeof window !== 'undefined') accept(window.savitriPushToken);
  return token;
};

/** Asks the app for its token, through whichever kind of bridge it offers. False when there is none. */
const ask = () => {
  try {
    const app = window[NAME];
    if (typeof app?.getPushToken === 'function') { accept(app.getPushToken()); return true; } // native Android
    if (typeof app?.postMessage === 'function') { app.postMessage(JSON.stringify({ type: 'getPushToken' })); return true; } // Flutter webview_flutter
    if (typeof window.ReactNativeWebView?.postMessage === 'function') { window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'getPushToken' })); return true; }
    if (typeof window.flutter_inappwebview?.callHandler === 'function') { // Flutter flutter_inappwebview
      // an app without the handler answers null, and one that answers with an object names the token inside
      ['getPushToken', 'getFCMToken'].forEach((h) => Promise.resolve(window.flutter_inappwebview.callHandler(h)).then((v) => accept(v?.token || v?.fcmToken || v), () => {}));
      return true;
    }
  } catch { /* the app's bridge failed: treated like an app that does not answer */ }
  return false;
};

/** Resolves with the app's token, or null when the app does not give one in time. */
export const requestNativeToken = async (seconds = 10) => {
  if (nativeToken()) return token;
  const hasBridge = ask();
  if (token) return token;
  // without a bridge, the app can only push the token in by itself: allow a short moment for that
  return new Promise((resolve) => {
    const stop = onNativeToken((t) => { clearTimeout(timer); stop(); resolve(t); });
    const timer = setTimeout(() => { stop(); resolve(null); }, (hasBridge ? seconds : 4) * 1000);
  });
};

/**
 * The installed Employee app (Flutter) saves its token on the server by itself once it knows the sign-in: it listens on
 * this handler. It normally notices the login on its own, but keeps an old sign-in after that has expired, so the
 * current one is handed over again. False when this is not such an app.
 */
export const tellAppSignIn = (signInToken, employee) => {
  if (typeof window.flutter_inappwebview?.callHandler !== 'function' || !signInToken) return false;
  try {
    const { _id, employeeId, fullName, phone, email } = employee || {};
    const body = { token: signInToken, employee: { _id, employeeId, fullName, phone, email } };
    Promise.resolve(window.flutter_inappwebview.callHandler('captureLoginResponse', JSON.stringify({ url: '/employee-portal/login', body }))).catch(() => {});
    return true;
  } catch {
    return false;
  }
};
