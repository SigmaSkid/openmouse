import type { SidebarDevice } from "../../device/types";

/** Presentation-only device entry. XInput devices are not HID authorization
 * groups; never pass this ID to the mouse/keyboard device controller. */
export interface ControllerDeviceEntry {
  index: "ultimate-bt";
  kind: "controller";
  name: string;
  connected: boolean;
  configurationMode: boolean;
  batteryPercent?: number;
  selected: boolean;
  canForget: boolean;
  transport: "webhid";
}
export type DeviceListEntry = SidebarDevice | ControllerDeviceEntry;
export interface ControllerDeviceActions {
  entry?: ControllerDeviceEntry;
  detected: boolean;
  add: () => void;
  open: () => void;
  remove: () => void;
}
const key = "openmouse-local-ultimate-bt-added-v1";
export function rememberedController(): boolean {
  try { return localStorage.getItem(key) === "1"; } catch { return false; }
}
export function rememberController(added: boolean): void {
  try { if (added) localStorage.setItem(key, "1"); else localStorage.removeItem(key); } catch {}
}
