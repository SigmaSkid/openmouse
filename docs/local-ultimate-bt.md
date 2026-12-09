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

Open the normal Vite URL. The Gamepad API silently discovers a supported controller after the browser exposes it. Devices → Add Device adds that discovered controller to the existing shelf and sidebar without changing its mode. Clicking the device entry requests configuration and displays the confirmation before the handshake. With no unregistered supported controller, Add Device opens the unchanged mouse/keyboard HID picker. Already-authorized configuration interfaces can also be detected. The local remembered device entry can be removed when disconnected. Native WebHID is captured before Bridge can install its shim. Controller discovery, mode switching, recovery, staged edits and verification are isolated from mouse and keyboard state. The controller workspace remains mounted when switching internal pages; the app displays a return link while configuration mode is active. Page shutdown cleanup is best effort; always explicitly disconnect. Protocol validators remain in controller-protocol. Experimental macros, names, flags and battery candidates are not established hardware support. This branch is English-only for new controller labels; artwork, generic device registry integration, upstream packaging and production deployment are deferred.

### Device workspace UI

The controller uses the same device rail, workspace tabs and card controls as OpenMouse: Overview, Performance, Buttons, Macro, Advanced and Profiles. Profile selection is available throughout the workspace; edits persist across tabs, and Apply uses the usual pending-change bar appearance. Range controls display percentages derived from raw firmware values and change by a single raw unit, without rounding persisted records to percent increments. Digital macros and battery candidates remain experimental. The large cross-device warning is now a compact status banner, and the sidebar distinguishes configuration mode from a detected normal-mode controller. No new firmware operations or artwork assets were introduced.

The UI uses the Windows driver as a feature reference, not an artwork or layout source. Analog settings show schematic active-travel previews, remapping supports an edited-only filter with saved values, and the apply dialog consolidates backup confirmation and write acknowledgement. No vendor images or firmware commands were added.

Selecting a remembered controller is navigation only; the user explicitly enters configuration mode. The normal-mode page includes a two-stick circularity test (72 angular bins, peak measured radius per bin, mean absolute radial error only with complete coverage). Profile selection is shared once above the settings workspace; the Profiles tab edits that selected slot rather than repeating the picker. Vibration selection sends a serialized transient pulse to the selected motor, independent of Apply; the original Windows USB capture and controller firmware establish command 8, but hardware validation of level scaling remains pending.

Circularity is part of Advanced → Live input test and consumes the existing configuration-mode diagnostic samples, normalized from 0–255. It is not a measurement of normal XInput output. Profile selection is only in Profiles; the setting tabs show a non-interactive editing context. Provisional battery values are omitted from the UI; the protocol decoder retains them for investigation. The user confirmed that transient vibration previews work and that intensity differs between levels.
