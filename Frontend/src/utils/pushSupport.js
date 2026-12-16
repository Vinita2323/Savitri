/**
 * What this browser can and cannot do for web push. Firebase only answers yes or no; this says which part is missing.
 * The list mirrors isSupported() in firebase/messaging.
 */

// Browsers by the name they put in their user agent. Phone makers' browsers look like a WebView but are not an app.
const BROWSERS = [
  [/HeyTapBrowser|OppoBrowser/i, 'Oppo/Realme/OnePlus browser'], [/VivoBrowser/i, 'Vivo browser'], [/MiuiBrowser/i, 'Xiaomi browser'],
  [/HuaweiBrowser/i, 'Huawei browser'], [/SamsungBrowser/i, 'Samsung Internet'], [/EdgA?\//, 'Edge'], [/OPR\/|OPT\//, 'Opera'],
  [/UCBrowser/i, 'UC Browser'], [/DuckDuckGo/i, 'DuckDuckGo'], [/Firefox\//, 'Firefox'],
];

/**
 * { webview, chrome, name }. webview: the page runs inside another app. chrome: not a browser known by another name.
 * name is short and readable, and says how the portal was opened.
 */
export const browserEnvironment = () => {
  if (typeof navigator === 'undefined') return { webview: false, chrome: false, name: 'unknown browser' };
  const ua = navigator.userAgent || '';
  const engine = /Chrome\/(\d+)/.exec(ua)?.[1] || /Firefox\/(\d+)/.exec(ua)?.[1];
  const android = /Android (\d+)/.exec(ua)?.[1];
  const brand = BROWSERS.find(([pattern]) => pattern.test(ua))?.[1];
  // Android marks its WebView with "; wv"; app wrappers add their own object to the page
  const webview = /;\s*wv\)/.test(ua) || Boolean(window.flutter_inappwebview || window.ReactNativeWebView || window.SavitriApp);
  // an app can make up its browser name and versions, so say which part is certain
  const label = webview ? (window.flutter_inappwebview ? 'Flutter app, reported as Chrome' : android ? 'Android WebView' : 'a WebView') : brand || (/Version\/[\d.]+ Chrome\//.test(ua) ? 'unknown WebView-type browser' : engine ? 'Chrome-based browser' : 'this browser');
  const mode = ['standalone', 'fullscreen', 'minimal-ui'].find((m) => window.matchMedia?.(`(display-mode: ${m})`).matches);
  return {
    webview,
    chrome: !webview && label === 'Chrome-based browser',
    name: `${[label, engine, android && `(Android ${android})`].filter(Boolean).join(' ')}, opened ${mode ? 'as an installed app' : 'as a page'}`,
  };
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
