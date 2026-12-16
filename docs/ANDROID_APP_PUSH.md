# Push notifications in the Employee Android app

`com.savitri.employee` 1.0.0 (Flutter, `flutter_inappwebview`) needs **no new APK** for push. This describes how it works
with the portal and what a future version must keep.

## How it works

1. The app gets an FCM token in Firebase project `swdms-681e9`.
2. After sign-in, the portal calls the app's handler `captureLoginResponse` with the current sign-in:
   `{"url": "/employee-portal/login", "body": {"token": …, "employee": {…}}}`.
3. The app saves its token with `POST /api/fcm-tokens/save` (`platform: "mobile"`). Employee requests there get the
   employee portal's sign-in checks and are stored on the employee.
4. The portal asks `GET /api/employee-portal/push-token/status` whether this sign-in has registered a token.
5. At logout, the portal removes the token registered by that sign-in and blocks that sign-in from registering again.

## What the server sends

A high-priority message with a `notification` part, so Android shows it even when the app is not running, and a `data`
part with `type`, `title`, `body`, `link` and `notificationId`.

| Notification | Channel | Sound |
|---|---|---|
| Everything except the confirmation below | `critical_order_alerts_v8` | The app's ringtone |
| "Selfie submitted" confirmation | `silent_notifications_v1` | None |

**If a new app version renames the ringing channel, reminders become silent.** Set `EMPLOYEE_APP_CHANNEL` on the server to
the new name at the same time, or keep creating the old channel.

## What a new app version must keep

- the handler `captureLoginResponse` and the call to `/fcm-tokens/save`
- both channels above, created at app start
- `google-services.json` of project `swdms-681e9`

A future app can instead hand its token to the page with `window.savitriSetPushToken(token)`.

## Recommended app changes

- **Security:** the app writes FCM tokens and captured login responses to the device log. Remove these in release builds.
- While the app is open, its notifications use the silent channel; only the portal's own ring is heard then.
- The browser name is hard-coded as Android 13 / Chrome 116, which misleads troubleshooting.

## If reminders do not arrive

- Banner code `app-token-missing`: look for `[PushRegistration]` in the server log.
- **Force stop** in Android settings blocks everything until the app is opened again.
- Phone makers' battery savers can block delivery. On OnePlus, Oppo and Realme: App info → Battery usage → allow
  background activity and auto launch.
