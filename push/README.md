# Push notifications

Start an agent, leave the desk, and your phone tells you when it is done, even with Pi closed. If you watched it finish,
your phone stays quiet.

## What it needs

| Device | Needs |
| --- | --- |
| iPhone, iPad | iOS 16.4 or newer, Pi at an https address, added to the Home Screen and opened from there |
| Android, desktop browsers | Pi at an https address or on localhost |
| Pi's Mac app | `brew install terminal-notifier`, allowed in System Settings → Notifications |

Only the Pi's owners can turn it on.

## Use

Open **Your settings → Notifications** on the device and turn on **Notify this device**. The first time it asks for a
contact, an email or an https address: push services want to know whom to reach. Turning it off forgets this device
only.

The notification has the session's name and "Finished" or "Stopped with an error", nothing of the conversation. A press
opens the session.

It is sent when a session's own run ends, not when you stop it and not while subagents still work. If you were looking
at the session as it ended, nothing is sent.

## Limits

- **The Mac's own notification has no switch.** If the Mac Pi runs on has `terminal-notifier`, every run you didn't
  watch shows one, with a sound, also when you never turned anything on. It is skipped while Pi's app is in front. To
  stop it, use the Mac's notification settings.
- Every device gets every session's notifications.
- A device that is offline for more than an hour may never get it. A failed one isn't sent again, and a restart of Pi
  can lose one.
- Someone who isn't an owner sees an empty Notifications page in their settings.
