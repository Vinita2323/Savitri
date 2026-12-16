import { redact } from '../utils/redact.js';

/**
 * Writes one log line for every refused or failed push-registration request, whatever refused it: sign-in check, rate
 * limit, validation or database. Never logs the request body or headers other than the browser's name.
 */
export const logPushRegistrationFailures = (req, res, next) => {
  const json = res.json.bind(res);
  res.json = (body) => {
    res.locals.reason = body?.message;
    return json(body);
  };
  res.on('finish', () => {
    if (res.statusCode < 400) return;
    console.warn(
      `[PushRegistration] ${req.method} push-token failed: HTTP ${res.statusCode} employee=${req.employee?.employeeId || 'not signed in'} reason="${redact(res.locals.reason)}" browser="${redact(req.headers['user-agent'], 160)}"`
    );
  });
  next();
};
