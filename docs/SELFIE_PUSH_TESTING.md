# Selfie reminder push: test on a real Android phone

Background delivery is **not confirmed** until the tests below pass on a physical phone. Automated tests use a simulated
clock and a desktop browser; they cannot show how Android treats a closed app.

## Before testing

1. Deploy **both** backend and frontend, and restart the backend. The site must use HTTPS.
2. The backend start-up log must show `Firebase Admin SDK initialized successfully`.
3. If index syncing is switched off on the server, run `node src/scripts/syncIndexes.js` in `Backend` once.
4. Use an active, approved test employee whose brand has selfie verification on. Test on a working day, inside office
   hours.

## Set up the phone

1. Open `https://naturalagrofarm.com/employee/login` in Chrome and sign in.
2. Tap **Turn on reminders for this device**, then **Allow**.
3. Chrome menu (⋮) → **Add to Home screen** → **Install**. Open the new "Employee" app and sign in. If it asks, turn
   reminders on there too.
4. Phone settings: notifications for Chrome / Employee are allowed, sound is on, ring volume is up, Do Not Disturb is
   off.

## Part 1: delivery (about 10 minutes)

Open **Notifications** (bell icon). Use **Send test now** for test 1 and **Send test in 30 seconds** for the others, then
put the app in the stated condition before the 30 seconds end.

| # | Condition | Expected | Result |
|---|---|---|---|
| 1 | App open on screen | Notification and sound | |
| 2 | App minimised (Home button) | Notification and sound | |
| 3 | Chrome tab closed (not installed app) | Notification and sound | |
| 4 | Installed app swiped away from recent apps | Notification and sound | |
| 5 | Screen locked for 10 minutes first | Notification and sound | |
| 6 | Tap the notification | Opens the Selfie page | |
| 7 | Signed out, then tap an earlier notification and sign in | Lands on the Selfie page | |
| 8 | Log out in the app, then wait for the next scheduled reminder | Nothing arrives on this phone | |

Test 8 needs a scheduled reminder, because the test button is only available while signed in.

Not expected to work: after **Force stop** in Android settings, nothing arrives until the app is opened again.

## Part 2: the 2-hour cycle (one working day)

The admin can shorten the cycle for this test: **Employees → Selfie Monitoring → Settings**, choose the test brand,
set the interval to 30 minutes. Set it back to 120 afterwards, and run at least one cycle at 120.

Leave the app closed after each step.

| Step | Expected messages | Result |
|---|---|---|
| Office start, no login selfie | "Login selfie required", then "overdue", then "missed" when the grace period ends | |
| Still no login selfie | "Login selfie still pending" every interval until office end, one each time | |
| Send the login selfie, then close the app | "Selfie submitted"; "Selfie verification due" one interval later | |
| Ignore it | "overdue", then "missed", then the next "due" one interval after the previous due time | |
| Check out | No more reminders that day | |

Pass only if every message arrives once, close to its time.

## Checking from the admin side

**Employees → Selfie Monitoring**: an employee marked **No reminder device** has not turned reminders on. **View
selfies → Reminder delivery** lists each send:

- **Sent**: Firebase accepted it. If the phone showed nothing, check phone settings and battery saver.
- **Failed** or **No device registered**: turn reminders on again on the phone.
- **Push not set up on server**: the backend has no Firebase credentials.

## If a phone delays or drops reminders

Some Android makers (Xiaomi, Oppo, Vivo, Realme, Samsung) restrict background apps. For Chrome and the Employee app, set
battery usage to **Unrestricted** and allow auto-start, then repeat tests 4 and 5.

## Known limits of a web app

- The notification sound is the phone's notification sound. A web app cannot set a custom sound or its own channel; that
  needs a native Android app.
- The app's own ring plays only while the portal is open, and only after the page has been tapped once.

Record the phone model, Android version and date with the results.
