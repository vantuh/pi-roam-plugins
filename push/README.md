# Push notifications

Start an agent, leave the desk, and your phone tells you when it is done, even with Pi closed. Your computer can tell
you too. While you are at a page of Pi, on any device, they stay quiet.

## What it needs

| Device | Needs |
| --- | --- |
| iPhone, iPad | iOS 16.4 or newer, Pi at an https address, added to the Home Screen and opened from there |
| Android, desktop browsers | Pi at an https address or on localhost |
| Mac | The same, in Chrome or in Pi installed from it as an app; in System Settings → Notifications allowed for Google Chrome, and for Pi if it is listed there |

Only the Pi's owners can turn it on.

## Use

Open **Your settings → Notifications** on the device, in the installed app if you use one, and turn on **Notify this
device**. The first time it asks for a contact, an email or an https address: push services want to know whom to reach.
Turning it off forgets this device only.

The notification has the session's name and "Finished" or "Stopped with an error", nothing of the conversation. A press
opens the session. A session's next one replaces the one before and alerts again.

It is sent when a session's run ends: not when you stop it, and not while its subagents still work.

**At Pi** means that on some device a page of Pi, whichever, is open in the window in front, and was touched in the last
two minutes: a key, the mouse, a finger. There [Finished runs](../finished/) tells you, so nothing is sent. With Pi
behind another window, in another tab, closed, or on a locked phone, you get the notification. When Pi can't tell, it
sends.

## Limits

- Pi's own Mac app gets no notifications: its web view has no Web Push.
- On a computer the browser has to be running, though Pi's window may be closed.
- With Pi open in several windows of one browser, a press takes all of them to the session.
- If you leave the desk with Pi in front, a run that ends in the first two minutes counts as seen. If you only read for
  longer than that, or work inside a widget, you get a notification though you are there.
- Every device gets every session's notifications, and any owner who is at Pi keeps all of them quiet.
- With Finished runs turned off nothing tells you of a run that ends while you are at Pi.
- A device that is offline for more than an hour may never get it. A failed one isn't sent again, only written to Pi's
  log, and a restart of Pi can lose one.
- Someone who isn't an owner sees an empty Notifications page in their settings.
