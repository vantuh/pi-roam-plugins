# Push notifications

Adapted from pi-durable-agent's `push` extension. Sends a Web Push notification to your devices when a session's agent
finishes, so the phone or tablet tells you even when Pi is closed.

## Usage

Open your settings, then Notifications, and turn on **Notify this device**. Before the first device, give a contact:
an email, or an https address on a public name (prefilled with the page's address when it is one). Push services use it
to reach the Pi's owner. Turning it off forgets this device only. Only the Pi's owners see the section.

- **iPhone and iPad:** iOS/iPadOS 16.4 or newer, and only in Pi added to the Home Screen, opened from there, at an https
  address. Safari's tab can't receive pushes.
- **Android and desktop browsers** (Chrome, Edge, Firefox, Safari on macOS) work at an https address or on localhost.
- **The macOS desktop app** can't receive pushes (its web view has no Web Push). Instead the server, which runs on this
  Mac, shows a native notification through `terminal-notifier` (`brew install terminal-notifier`; allow it in System
  Settings → Notifications). It is skipped while Pi Roam.app is the frontmost app (the `vantuh.finished` toast says it
  there). Pressing it brings Pi Roam.app forward and its page shows the session (`Push.open`, followed by the app's
  page only, for 30 seconds). Without the tool, nothing.

## Behavior

- **When.** A run of a session's main conversation ends with an answer ("Finished"), or fails on its own: a model
  error, no model, a fault, the turn or restart limit ("Stopped with an error"). A Stop, a reset or nothing to answer
  sends nothing. The session's worker (`worker.ts`) waits 5 seconds, then the server (`server.ts`) decides.
- **Not when you watched it.** A page that shows the session, visible and in focus, when the session stops working
  tells the server it saw it (`Push.seen`); for 15 seconds after that the session sends nothing. Working at the
  computer keeps the phone quiet.
- **Not while it works on.** A session still working when the server decides (a subagent runs, its report started the
  next run) sends nothing; its last run's end does.
- **The notification:** the session's name as the title, "Finished" or "Stopped with an error" as the body; nothing of
  the conversation. Pressing it focuses an open Pi window and shows the session, or opens the session's address.
- **The service worker** (`sw.ts`, served at `/x/vantuh.push/sw.js`, scope `/x/vantuh.push/`) only shows pushes and
  opens them. Pi Roam's own worker (`/sw.js`, scope `/`) keeps the app; this one never controls a page, so a press asks
  the open page to move over a `BroadcastChannel`. It also leaves the press in Cache Storage (`vantuh.push.open`), which
  the page takes on load and on coming back to the front, for 60 seconds: iOS opens a killed Home Screen app at its
  start address (`/`, whatever `openWindow` names), and a page still loading misses the channel.

## Configuration

`vantuh.push.json` in the Pi's data directory (mode 0600) holds the VAPID keys, the contact and the devices (at most 20,
one per endpoint), never any conversation content. Changes run one at a time and a file that can't be read is never
replaced. Endpoints are accepted only on the browsers' push services (FCM, Mozilla, Windows, Apple). Signing (VAPID, ES256)
and encryption (RFC 8291, `aes128gcm`) are Node's crypto alone (`web-push.ts`).

## Limits

- At most once: a worker that stops within its 5-second wait, or a server restart, loses that push. A failed send is not
  retried; the device stays unless its push service says it is gone (404, 410).
- "Seen" is kept in the server's memory: an Apply or a restart forgets it.
- Every device of the Pi gets every session's push: no per-person or per-session choice.
