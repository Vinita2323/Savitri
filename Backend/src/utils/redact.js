/**
 * Makes a text safe to write to the log: removes tokens, keys, sign-in headers, project numbers, link paths and emails,
 * and keeps it on one line (text sent by a client must not be able to fake log lines).
 */
export const redact = (text, max = 300) =>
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
    // eslint-disable-next-line no-control-regex
    .replace(/[\s\u0000-\u001f\u007f]+/g, ' ')
    .replace(/"/g, "'")
    .trim()
    .slice(0, max);
