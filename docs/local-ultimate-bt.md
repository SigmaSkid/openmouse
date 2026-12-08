# Experimental Ultimate Bluetooth integration

This branch is for local development in the SigmaSkid forks, not a proposed upstream controller architecture. The sibling controller-protocol checkout must be on feat/8bitdo-ultimate-bt and built before running OpenMouse. The Vite alias and TypeScript path point to its built 8bitdo entry; npm dependencies and lockfile are unchanged. No separate HTTP server is needed.

```fish
cd ~/Documents/GitHub/openmouse/controller-protocol
git switch feat/8bitdo-ultimate-bt
and git pull --ff-only
and npm run build
cd ~/Documents/GitHub/openmouse/openmouse
git fetch origin
git switch feat/8bitdo-ultimate-bt
and npm ci
and npm run dev -- --host 127.0.0.1
```

Open the normal Vite URL, select Devices → Add Device → 8BitDo Ultimate Bluetooth. The controller appears in the existing device shelf and Your devices sidebar after configuration loads. Selecting its saved device entry opens its configuration workspace. The standard mouse/keyboard HID picker is unchanged, and the controller-specific choice is necessary because XInput cannot be listed in WebHID until configuration mode is entered. The local remembered device entry can be removed when disconnected (this does not revoke a hidden USB interface permission). Native WebHID is captured before Bridge can install its shim. Controller discovery, mode switching, recovery, staged edits and verification are isolated from mouse and keyboard state. The controller workspace remains mounted when switching internal pages; the app displays a return link while configuration mode is active. Page shutdown cleanup is best effort; always explicitly disconnect. Protocol validators remain in controller-protocol. Experimental macros, names, flags and battery candidates are not established hardware support. This branch is English-only for new controller labels; artwork, generic device registry integration, upstream packaging and production deployment are deferred.
