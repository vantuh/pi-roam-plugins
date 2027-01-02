# Building push

What it does for people is in `README.md`.

| | |
| --- | --- |
| `notify.ts` | on the server: when a push goes, and to whom |
| `web-push.ts` | how one is signed, encrypted and sent |
| `store.ts` | the file with the keys, the contact and the devices |
| `server.ts` | what the page can ask for (`contract.ts`), and the worker's address |
| `web.tsx` | on the page: whether somebody is at it |
| `settings.tsx` | turning it on and off for this device |
| `sw.ts`, `pressed.ts` | the service worker, which shows a push and says that it was pressed; the page, which opens its session |

- **When.** The server follows the sessions itself and asks [`finished/run-ends.ts`](../finished/run-ends.ts) whether a
  run ended and how, as the page of `finished` does. An Apply or a restart forgets the ends it was waiting on.
- **At Pi.** As a run ends the server asks all open pages (the event `Push.asked`). One that is visible, in focus and
  was touched in the last two minutes answers (`Push.here`); without an answer within two seconds the push goes. Asked,
  not kept: a page that crashed, sleeps or lost its link says nothing, so it can't silence a phone.
- **The listeners on the window** (`TOUCHES` in `web.tsx`) only note the time. A browser says nothing of a person who
  left: `document.hasFocus()` stays true at an empty desk, and the Idle Detection API is Chrome's alone and asks for a
  permission.
- **The service worker** (`sw.ts`, served at `/x/vantuh.push/sw.js`, scope `/x/vantuh.push/`) only shows pushes and
  opens them. Pi Roam's own worker (`/sw.js`, scope `/`) keeps the app; this one never controls a page, so a press asks
  the open page to move over a `BroadcastChannel`. It also leaves the press in Cache Storage (`vantuh.push.open`), which
  the page takes on load and on coming back to the front, for 60 seconds: iOS opens a killed Home Screen app at its
  start address (`/`, whatever `openWindow` names), and a page still loading misses the channel.
- **Storage.** `vantuh.push.json` in the Pi's data directory (mode 0600) holds the VAPID keys, the contact and the
  devices (at most 20, one per endpoint), never any conversation content. Changes run one at a time and a file that
  can't be read is never replaced.
- **Sending** (`web-push.ts`). Endpoints are accepted only on the browsers' push services (FCM, Mozilla, Windows,
  Apple). Signing (VAPID, ES256) and encryption (RFC 8291, `aes128gcm`) are Node's crypto alone. A push lives an hour at
  the push service (`TTL_SECONDS`). A device is forgotten when its service says it is gone (404, 410); any
  other failure goes to `reportError` with the service's host alone, never the endpoint.
- **The key.** A browser keeps its subscription when the server has lost its file, and gives it out again, though nothing
  signed with the new key reaches it. So turning it on compares the keys and subscribes anew.
- `test/run-end.test.ts` lets the runs of real sessions end on a faux model and reads the push a made-up device gets;
  its `fetch` is a stand-in, so nothing leaves the machine. The page in front, behind and closed is a browser test.
