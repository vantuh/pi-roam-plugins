# Building push

What it does for people is in `README.md`.

- **When.** A run of a session's main conversation ends with an answer, or fails on its own: a model error, no model, a
  fault, the turn or restart limit. A Stop, a reset or nothing to answer sends nothing. The session's worker
  (`worker.ts`) waits 5 seconds, then the server (`server.ts`) decides; a session still working then sends nothing, its
  last run's end does.
- **Seen.** A page that shows the session, visible and in focus, when it stops working tells the server (`Push.seen`);
  for 15 seconds after that the session sends nothing. It is kept in the server's memory: an Apply or a restart forgets
  it.
- **The service worker** (`sw.ts`, served at `/x/vantuh.push/sw.js`, scope `/x/vantuh.push/`) only shows pushes and
  opens them. Pi Roam's own worker (`/sw.js`, scope `/`) keeps the app; this one never controls a page, so a press asks
  the open page to move over a `BroadcastChannel`. It also leaves the press in Cache Storage (`vantuh.push.open`), which
  the page takes on load and on coming back to the front, for 60 seconds: iOS opens a killed Home Screen app at its
  start address (`/`, whatever `openWindow` names), and a page still loading misses the channel.
- **The Mac's notification** (`native.ts`): the app's web view has no Web Push, so the server, on that Mac, runs
  `terminal-notifier`, independently of the devices turned on. Pressing it brings Pi Roam.app forward and its page shows
  the session (`Push.open`, followed by the app's page only, for 30 seconds).
- **Storage.** `vantuh.push.json` in the Pi's data directory (mode 0600) holds the VAPID keys, the contact and the
  devices (at most 20, one per endpoint), never any conversation content. Changes run one at a time and a file that
  can't be read is never replaced.
- **Sending** (`web-push.ts`). Endpoints are accepted only on the browsers' push services (FCM, Mozilla, Windows,
  Apple). Signing (VAPID, ES256) and encryption (RFC 8291, `aes128gcm`) are Node's crypto alone. A push lives an hour at
  the push service (`TTL_SECONDS`). A device is forgotten when its service says it is gone (404, 410).
