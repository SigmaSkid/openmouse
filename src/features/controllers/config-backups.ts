/** Local pre-write backups. Never silently discard a failed persistence
 * attempt; write verification remains the protocol session's responsibility. */
type Kind = "wired" | "receiver";
type StorageAccess = Pick<Storage, "getItem" | "setItem">;
export const BACKUP_LIMIT = 8;
export interface ConfigBackup { savedAt: number; kind: Kind; firmware: number; bytes: number[] }
function valid(value: unknown): value is ConfigBackup {
  if (!value || typeof value !== "object") return false;
  const entry = value as ConfigBackup;
  return Number.isFinite(entry.savedAt) && (entry.kind === "wired" || entry.kind === "receiver") &&
    Number.isInteger(entry.firmware) && Array.isArray(entry.bytes) &&
    entry.bytes.length === (entry.kind === "wired" ? 1940 : 1652) &&
    entry.bytes.every(b => Number.isInteger(b) && b >= 0 && b <= 255);
}
function key(kind: Kind) { return "openmouse-ultimate-bt-backups-v1-" + kind; }
export function readBackups(storage: StorageAccess, kind: Kind): ConfigBackup[] {
  const raw = storage.getItem(key(kind));
  if (raw === null) return [];
  const entries: unknown = JSON.parse(raw);
  if (!Array.isArray(entries) || entries.some(entry => !valid(entry) || entry.kind !== kind))
    throw Error("Invalid saved controller backup history");
  return entries as ConfigBackup[];
}
export function saveBackup(storage: StorageAccess, kind: Kind, firmware: number, raw: Uint8Array): ConfigBackup {
  const entry: ConfigBackup = {savedAt: Date.now(), kind, firmware, bytes: Array.from(raw)};
  if (!valid(entry)) throw Error("Invalid controller backup");
  const history = readBackups(storage,kind);
  const last = history[0];
  if (last && last.firmware === firmware && last.bytes.every((byte,i)=>byte===entry.bytes[i])) return last;
  const next = JSON.stringify([entry,...history].slice(0,BACKUP_LIMIT));
  storage.setItem(key(kind),next);
  if (storage.getItem(key(kind)) !== next) throw Error("Controller backup could not be verified");
  return entry;
}
