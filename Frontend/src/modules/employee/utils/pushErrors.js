/** Turns a push registration failure into something an employee can read and send to the administrator. */
import { browserEnvironment } from '../../../utils/pushSupport';

export const STAGE_LABELS = {
  browser: 'Checking this browser',
  worker: 'Starting the notification service (service worker)',
  app: 'Getting the notification token from the app',
  token: 'Getting a push token from Google (FCM)',
  server: 'Saving this device on the server',
};

/** Removes anything secret from an error text: tokens, keys, sign-in headers, project numbers, link paths, emails. */
export const redact = (text) =>
  String(text ?? '')
    .replace(/\bBearer\s+[^\s"']+/gi, 'Bearer [hidden]')
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[hidden]')
    .replace(/AIza[\w-]{10,}/g, '[hidden]')
    .replace(/\bhttps?:\/\/[^\s"')]+/gi, (url) => { try { return new URL(url).host; } catch { return '[link]'; } })
    .replace(/projects\/[\w-]+/g, 'projects/[hidden]')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[hidden email]')
    // long mixed strings are tokens or keys; error codes are lower-case words and stay readable
    .replace(/[\w:-]{25,}/g, (s) => (/\d/.test(s) && /[A-Z]/.test(s) ? '[hidden]' : s))
    .replace(/\b\d{9,}\b/g, '[hidden]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);

const RETRY_THEN_TELL = 'Try again. If it keeps failing, send a screenshot of this message to your administrator.';

const hintFor = ({ stage, code, status, message }) => {
  if (stage === 'server') {
    if (!status) return 'The app could not reach the server. Check the internet connection, then try again.';
    if (status === 401) return 'Your sign-in has expired. Sign in again.';
    if (status === 403) return 'This account is not allowed to do this. Contact your administrator.';
    if (status === 404) return 'The server does not have this feature yet. Ask your administrator to update it.';
    if (status === 429) return 'Too many attempts. Wait a minute, then try again.';
    if (status >= 500) return `The server had a problem. ${RETRY_THEN_TELL}`;
    return RETRY_THEN_TELL;
  }
  if (stage === 'app') return 'This version of the app cannot receive reminders yet. Update the app if a newer version is available. Until then, open the portal in Google Chrome and turn reminders on there.';
  if (stage === 'browser' && !browserEnvironment().chrome) return 'This browser cannot receive reminders. Open the portal in Google Chrome, turn reminders on there, and use Chrome\'s menu to install it on the home screen.';
  if (stage === 'browser') return 'Use an up-to-date Google Chrome (not a private tab). On Android, install the app from Chrome.';
  if (stage === 'worker') return 'Close the app and open it again. If it still fails, clear this site\'s data in the browser settings and sign in again.';
  if (code === 'timeout') return 'Google\'s push service is not answering. Check the internet connection and turn off any VPN or ad blocker. If it answers late, setup finishes by itself.';
  if (code === 'AbortError' || /push service/i.test(message)) return 'This phone or browser cannot reach Google\'s push service. Turn off VPN, ad blocker and Private DNS, and check Google Play services. In Brave, enable "Use Google services for push messaging".';
  if (code === 'NotAllowedError' || code === 'messaging/permission-blocked') return 'Allow notifications for this app in the phone and browser settings.';
  if (code === 'InvalidStateError' || code === 'InvalidAccessError') return 'Clear this site\'s data in the browser settings, then sign in again.';
  return RETRY_THEN_TELL;
};

/** Error from getFCMTokenOrThrow (stage browser / worker / token) -> what the banner shows. */
export const describeDeviceError = (err) => {
  const info = { stage: err?.stage || 'token', code: redact(err?.code || err?.name || 'unknown-error').slice(0, 80), status: null, message: redact(err?.message) || 'No further details were given.' };
  return { ...info, hint: hintFor(info) };
};

/** Error from the registration request to our own server (see employeePortalService.registerPush). */
export const describeServerError = (err) => {
  const status = err?.status || null;
  const info = {
    stage: 'server',
    status,
    code: redact(err?.code || (status ? `HTTP_${status}` : err?.transport || 'NO_RESPONSE')).slice(0, 80),
    message: redact(status ? err?.serverMessage || `The server answered with an error (HTTP ${status}).` : `No response from the server${err?.transportMessage ? `: ${err.transportMessage}` : ''}.`),
  };
  return { ...info, hint: hintFor(info) };
};
