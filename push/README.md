# Push notifications

Start an agent, leave the desk, and your phone tells you when it is done, even with Pi closed. Your computer can tell
you too. If you watched it finish, they stay quiet.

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

It is sent when a session's own run ends, not when you stop it and not while subagents still work. If you were looking
at the session as it ended, nothing is sent.

## Limits

- Pi's own Mac app gets no notifications: its web view has no Web Push.
- On a computer the browser has to be running, though Pi's window may be closed.
- With Pi open in several windows of one browser, a press takes all of them to the session.
- Every device gets every session's notifications.
- A device that is offline for more than an hour may never get it. A failed one isn't sent again, and a restart of Pi
  can lose one.
- Someone who isn't an owner sees an empty Notifications page in their settings.
