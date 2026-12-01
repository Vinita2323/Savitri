// Firebase Cloud Messaging Service Worker (SOP Standard)
importScripts('https://www.gstatic.com/firebasejs/12.18.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/12.18.0/firebase-messaging-compat.js');

// A new version of this file takes over at once, not only after every tab of the site has been closed
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Firebase configuration (Live Project)
const firebaseConfig = {
  apiKey: "AIzaSyCTPH6aJv5ZVqJZvhzyoHq7ug5Vm-d-a18",
  authDomain: "swdms-681e9.firebaseapp.com",
  projectId: "swdms-681e9",
  storageBucket: "swdms-681e9.firebasestorage.app",
  messagingSenderId: "990297902089",
  appId: "1:990297902089:web:e4bbb9309555826d8cbcd8",
  measurementId: "G-B8BWS8KVNV"
};

try {
  // Initialize Firebase in Service Worker
  firebase.initializeApp(firebaseConfig);
  const messaging = firebase.messaging();

  // Handle background push messages
  messaging.onBackgroundMessage((payload) => {
    console.log('[firebase-messaging-sw.js] Received background push message:', payload);
    
    const notificationTitle = payload.notification?.title || payload.data?.title || 'Savitri Notification';
    const notificationOptions = {
      body: payload.notification?.body || payload.data?.body || '',
      icon: payload.notification?.icon || payload.data?.icon || '/LogoSavitri.png',
      badge: '/LogoSavitri.png',
      data: payload.data || {},
    };
    // Selfie reminders: phones play their own notification sound here (a web page cannot choose it), so make them hard to
    // miss: vibrate, and stay on screen until tapped. The ring itself plays as soon as the employee portal is open.
    if (/^(selfie_(due|overdue|login_required|missed)|push_test)$/.test(String(payload.data?.type || ''))) {
      Object.assign(notificationOptions, { tag: 'selfie-reminder', renotify: true, requireInteraction: true, vibrate: [400, 200, 400, 200, 800] });
    } else if (String(payload.data?.link || '').startsWith('/employee/')) {
      notificationOptions.vibrate = [200, 100, 200];
      // the same notification delivered twice replaces itself
      if (payload.data.notificationId) notificationOptions.tag = payload.data.notificationId;
    }

    return self.registration.showNotification(notificationTitle, notificationOptions);
  });
} catch (err) {
  console.warn('[firebase-messaging-sw.js init warning]:', err.message);
}

// Handle notification click and navigation (SOP Standard)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  
  const data = event.notification.data;
  const targetUrl = data?.link || '/';
  
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Employee notifications: reuse an open employee tab only, never take over another panel's tab
      if (targetUrl.startsWith('/employee/')) {
        const open = clientList.find((c) => new URL(c.url).pathname.startsWith('/employee'));
        if (!open) return clients.openWindow(targetUrl);
        // navigate() is refused for a tab this worker does not control yet: open the page in a new window then
        return open.focus().then((c) => c.navigate(targetUrl)).catch(() => clients.openWindow(targetUrl));
      }
      // If a window is already open, focus it and navigate
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client && targetUrl !== '/') {
            return client.navigate(targetUrl);
          }
          return client;
        }
      }
      // Otherwise open new window
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
