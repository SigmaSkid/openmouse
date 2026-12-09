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

Open the normal Vite URL. The Gamepad API silently discovers a supported controller after the browser exposes it. Devices → Add Device adds that discovered controller to the existing shelf and sidebar without changing its mode. Clicking the device entry opens its workspace; entering configuration mode explicitly displays confirmation before the handshake. With no unregistered supported controller, Add Device opens the unchanged mouse/keyboard HID picker. Already-authorized configuration interfaces can also be detected. The local remembered device entry can be removed when disconnected. Native WebHID is captured before Bridge can install its shim. Controller discovery, mode switching, recovery, staged edits and verification are isolated from mouse and keyboard state. The controller workspace remains mounted when switching internal pages; the app displays a return link while configuration mode is active. Page shutdown cleanup is best effort; always explicitly disconnect. Protocol validators remain in controller-protocol. Experimental macros, names, flags and battery candidates are not established hardware support. This branch is English-only for new controller labels; artwork, generic device registry integration, upstream packaging and production deployment are deferred.

### Device workspace UI

The controller uses the same device rail, workspace tabs and card controls as OpenMouse: Overview, Performance, Buttons, Macro, Advanced and Profiles. Profile selection is confined to the Profiles tab; edits persist across tabs, and Apply uses the usual pending-change bar appearance. Range controls display percentages derived from raw firmware values and change by a single raw unit, without rounding persisted records to percent increments. Digital macros and battery candidates remain experimental. The large cross-device warning is now a compact status banner, and the sidebar distinguishes configuration mode from a detected normal-mode controller. No new firmware operations or artwork assets were introduced.

The UI uses the Windows driver as a feature reference, not an artwork or layout source. Analog settings show schematic active-travel previews, remapping supports an edited-only filter with saved values, and Apply automatically saves a local pre-write backup. No vendor images or firmware commands were added.

Selecting a remembered controller is navigation only. Vibration selection sends a serialized transient pulse to the selected motor independently of Apply; the user confirmed distinct physical intensity levels.

Circularity is part of Advanced → Live input test and consumes the existing configuration-mode diagnostic samples, normalized from 0–255. It is not a measurement of normal XInput output. Profile selection is only in Profiles; the setting tabs show a non-interactive editing context. Battery estimates appear in Overview and the sidebar while the configuration session is open. The user confirmed that transient vibration previews work and that intensity differs between levels.

### Battery and automatic backups

Controller firmware 1.11 diagnostic byte 10 originates from RAM 0x20538, populated by the voltage-dependent calculation at 0x0102A1B0 and returned by 0x0101E104. Windows receiver capture command 3 (1599 payloads, 24 bytes each) has byte 23 equal to 97 in 1598 payloads and 99 in one. Subsequent browser logs have 100. Receiver byte 23 is a strong candidate, not independently firmware-confirmed; the overview labels the reading a device estimate and identifies the inferred source in a tooltip. The app samples on connection, on reload, during live diagnostics and once per minute when idle in configuration mode. No battery polling or automatic mode switch in normal gamepad mode. Apply immediately stores a verified localStorage copy of the pre-write record, with eight recent entries per transport and deduplication. No download or confirmation is required. If browser storage fails, no persistent command is sent. The current record and latest automatic backup remain downloadable in Advanced. Browser storage is origin-local and can be cleared; it is not an external backup and is not separated by physical controller serial number. Protocol baseline/staging/commit readback checks are unchanged.

Stick and trigger thresholds use OpenMouse's existing editable StepperSlider. Typed percentages round to the nearest firmware unit (1/128 or 1/255), and bounds prevent crossed endpoints. Circularity reports average positive and negative radial deviation separately, mean absolute raw error, radial-clamped error and mean-radius-normalized shape error. These are computed from the same 72 measured angular sectors, only when coverage is complete; no settings are changed by either normalization metric.

The Sticks card exposes the separate Disable deadzone feature (0x1000), confirmed by controller firmware 1.11 to reduce the internal radial threshold rather than eliminate it. Star/P1/P2 mapping choices additionally expose experimental Turbo and Auto-turbo modifier commands. These are not available as macro steps or ordinary face-button outputs. Existing automatic backups and guarded writes remain unchanged.

Initialized, inactive profiles can be reversibly disabled or re-enabled from the Profiles tab. The editor stages a separate availability change, preserves all section bytes, prevents disabling the active or last enabled slot, and requires Apply before further profile edits. Uninitialized slots are not created and no data is erased. Behavior on hardware remains to be verified.

Standard macro steps now support multi-button masks and independent eight-way full-deflection directions for both sticks. Expand a step to edit its buttons and direction controls; the collapsed header summarizes the combined input. Raw duration and actual playback remain experimental. The standard record does not support proportional analog magnitude. An active extended macro section blocks standard edits when detectable in wired reads.

Advanced → Firmware extensions inspects each wired profile's extended macro and vibration section flags and raw initialized motor endpoints. Receiver extension state is explicitly unavailable rather than assumed erased. Known extended sections disable the corresponding ordinary editors, since firmware selects the extended execution path. No extended flash writes or initialization commands are implemented.
