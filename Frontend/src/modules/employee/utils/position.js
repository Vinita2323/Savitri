const PROBLEMS = {
  1: ['DENIED', 'Location permission is blocked. Allow location for this app in the phone settings, then try again.'],
  2: ['UNAVAILABLE', 'Your location could not be found. Turn on location (GPS) and try again, if possible near a window or outside.'],
  3: ['TIMEOUT', 'Finding your location took too long. Move near a window or outside and try again.'],
};

/** The device's position now (never a remembered one). Rejects with { code, message } an employee can act on. */
export const currentPosition = () =>
  new Promise((resolve, reject) => {
    const fail = (code, message) => reject(Object.assign(new Error(message), { code }));
    if (!window.isSecureContext || !navigator.geolocation) return fail('UNSUPPORTED', 'This device or browser cannot give its location.');
    return navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy }),
      (err) => fail(...(PROBLEMS[err.code] || PROBLEMS[2])),
      { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 }
    );
  });

/** Latitude and longitude from what people paste: "22.71, 75.85" or a full Google Maps link. Null when there are none. */
export const parseMapText = (text) => {
  const t = decodeURIComponent(String(text || '').trim().replace(/%(?![0-9a-f]{2})/gi, '%25'));
  const N = '(-?\\d{1,3}(?:\\.\\d+)?)';
  // the pin of a place link (!3d..!4d..) is exact; "@" is only the middle of the map
  const m = [new RegExp(`!3d${N}!4d${N}`), new RegExp(`[?&](?:q|query|ll|destination)=(?:loc:)?${N},\\s*${N}`), new RegExp(`@${N},${N}`), new RegExp(`^${N}\\s*,\\s*${N}$`)].map((r) => r.exec(t)).find(Boolean);
  if (!m) return null;
  const latitude = Number(m[1]); const longitude = Number(m[2]);
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 && (latitude || longitude) ? { latitude, longitude } : null;
};
