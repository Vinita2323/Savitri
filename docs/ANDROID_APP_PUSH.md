# Push notifications in the Android app (APK)

The APK shows `https://naturalagrofarm.com/employee` in a WebView. Android WebView has no web push, so the app must
receive pushes itself through Firebase Cloud Messaging (FCM) and give its token to the page. The page and the server
already support this. The app needs the six changes below.

The code samples are starting points and have not been compiled against this app.

## 1. Firebase project

Register the app's package name in Firebase project **`swdms-681e9`** and put that project's `google-services.json` in
`android/app/`. With any other project, every push fails with `messaging/mismatched-credential`.

## 2. Notification permission and channels

On Android 13 and later, request `POST_NOTIFICATIONS` at run time. Create both channels at every app start, before any
push can arrive:

| Channel ID | Name | Importance | Sound |
|---|---|---|---|
| `selfie_reminders` | Selfie reminders | High | `res/raw/selfie_reminder` (your sound file), vibration on |
| `employee_updates` | Updates | High | Default |

The sound belongs to the channel. Android fixes it when the channel is first created; to change it later, use a new
channel ID and tell the backend developer (`forAndroidApp` in `Backend/src/utils/pushNotificationHelper.js`).

## 3. Give the token to the page

Do this after each page load **and** whenever Firebase issues a new token. JSON-encode the token rather than joining
strings:

```js
window.savitriPushToken = TOKEN;
window.savitriSetPushToken && window.savitriSetPushToken(TOKEN);
```

The page registers it once an employee is signed in, replaces it when it changes and removes it at logout. The app must
not call the API itself.

Do this only while the WebView is showing `https://naturalagrofarm.com`.

Optional: the page also asks for the token. Answer in whichever way fits the app:

| App type | The page calls |
|---|---|
| Native Android | `SavitriApp.getPushToken()`, returning the token or an empty string |
| Flutter `webview_flutter` | `SavitriApp.postMessage('{"type":"getPushToken"}')`; answer with the script above |
| Flutter `flutter_inappwebview` | handler `getPushToken`, returning the token |
| React Native WebView | `postMessage('{"type":"getPushToken"}')`; answer with the script above |

### Flutter (`webview_flutter`)

```dart
Future<void> sendToken() async {
  final token = await FirebaseMessaging.instance.getToken();
  final url = Uri.tryParse(await controller.currentUrl() ?? '');
  if (token == null || url?.scheme != 'https' || url?.host != 'naturalagrofarm.com') return;
  final t = jsonEncode(token);
  await controller.runJavaScript(
      'window.savitriPushToken=$t;window.savitriSetPushToken&&window.savitriSetPushToken($t);');
}

// NavigationDelegate(onPageFinished: (_) => sendToken())
// FirebaseMessaging.instance.onTokenRefresh.listen((_) => sendToken());
```

### Native Android (Kotlin)

```kotlin
fun sendToken() = FirebaseMessaging.getInstance().token.addOnSuccessListener { token ->
    val url = Uri.parse(webView.url ?: "")
    if (url.scheme == "https" && url.host == "naturalagrofarm.com") {
        val t = JSONObject.quote(token)
        webView.evaluateJavascript(
            "window.savitriPushToken=$t;window.savitriSetPushToken&&window.savitriSetPushToken($t);", null)
    }
}
// call from WebViewClient.onPageFinished and from FirebaseMessagingService.onNewToken (on the main thread)
```

## 4. What the server sends

A high-priority message with a `notification` part, so Android shows it and plays the channel's sound even when the app
is closed. The `data` part holds `type`, `title`, `body`, `link` and `notificationId`.

## 5. App open

Android does not show the notification while the app is in front. Show it yourself (`onMessage` in Flutter,
`onMessageReceived` in Kotlin) on channel `selfie_reminders` when `type` is `selfie_due`, `selfie_overdue`,
`selfie_missed`, `selfie_login_required` or `push_test`, otherwise on `employee_updates`.

## 6. Tapping a notification

Open `https://naturalagrofarm.com` + `data.link` in the WebView, both when the app was closed (launch intent /
`getInitialMessage`) and in the background (`onNewIntent` / `onMessageOpenedApp`). Accept only links starting with
`/employee/`.

## Checking it

1. Install the new APK, sign in, and allow notifications. The yellow warning disappears, and **Notifications** shows
   "Reminders are on for this device".
2. Follow `SELFIE_PUSH_TESTING.md`, skipping its Chrome installation steps and test 3. Include one full 2-hour cycle.
3. If the warning says `app-token-missing`, step 3 is not working. If sends fail with `messaging/mismatched-credential`
   (admin: Selfie Monitoring → View selfies → Reminder delivery, or the server log), check step 1.

An employee who also turned reminders on in Chrome on the same phone gets each reminder twice: log out there.
