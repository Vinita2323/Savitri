/**
 * What this browser can and cannot do for web push. Firebase only answers yes or no; this says which part is missing.
 * The list mirrors isSupported() in firebase/messaging.
 */

/** { webview, name }: whether the page runs inside another app's built-in browser, and a short readable name. */
export const browserEnvironment = () => {
  if (typeof navigator === 'undefined') return { webview: false, name: 'unknown browser' };
  const ua = navigator.userAgent || '';
  const engine = /Chrome\/(\d+)/.exec(ua)?.[1];
  const android = /Android (\d+)/.exec(ua)?.[1];
  // Android marks its WebView with "; wv"; app wrappers add their own object to the page
  const webview = /;\s*wv\)/.test(ua) || (/Android/.test(ua) && /Version\/\d+\.\d+ Chrome\//.test(ua)) || Boolean(window.flutter_inappwebview || window.ReactNativeWebView);
  const label = webview ? (android ? 'Android WebView' : 'a WebView') : engine ? 'Chrome-based browser' : 'this browser';
  return { webview, name: [label, engine, android && `(Android ${android})`].filter(Boolean).join(' ') };
};

/** Missing features that can be checked at once. */
export const missingPushFeatures = () => {
  if (typeof window === 'undefined') return ['a browser'];
  const has = (type, member) => typeof window[type] !== 'undefined' && Object.prototype.hasOwnProperty.call(window[type].prototype, member);
  return [
    !window.isSecureContext && 'a secure (https) connection',
    !('serviceWorker' in navigator) && 'service workers',
    !('PushManager' in window) && 'push messaging',
    !('Notification' in window) && 'notifications',
    !('fetch' in window) && 'fetch',
    !navigator.cookieEnabled && 'cookies (blocked)',
    !has('ServiceWorkerRegistration', 'showNotification') && 'permission for a service worker to show notifications',
    !has('PushSubscription', 'getKey') && 'push subscriptions',
    !window.indexedDB && 'browser storage (IndexedDB)',
  ].filter(Boolean);
};

/** Why browser storage cannot be used ('' when it can): it may exist and still refuse to open. */
export const storageProblem = () =>
  new Promise((resolve) => {
    try {
      const request = window.indexedDB.open('savitri-push-storage-check');
      request.onsuccess = () => { request.result.close(); window.indexedDB.deleteDatabase('savitri-push-storage-check'); resolve(''); };
      request.onerror = () => resolve(request.error?.name || 'refused');
    } catch (err) {
      resolve(err?.name || 'refused');
    }
  });
