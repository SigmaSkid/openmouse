// Capture real WebHID before the app installs its Bridge shim. This feature
// intentionally never uses the shim or adds controller IDs to mouse filters.
let browserHid: HID | undefined;
export function captureNativeControllerHid(): void { browserHid = navigator.hid; }
export function nativeControllerHid(): HID | undefined { return browserHid; }
