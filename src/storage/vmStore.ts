/**
 * Vansh VM local storage.
 *
 * "Installing" an OS copies its image into a local folder and records it in a
 * manifest. Two locations are supported, both exposed as directory handles:
 *   - "folder": a real folder on the laptop picked by the user (Chrome/Edge/Brave)
 *   - "opfs":   the browser's private on-disk storage (works in Firefox too)
 * Installed images are read back lazily as File objects, so nothing big is
 * ever held in RAM and nothing is re-uploaded on the next visit.
 */
import type { OsType } from "@/config/operatingSystems";

export interface VmEntry {
  id: string;
  name: string;
  filename: string;
  size: number;
  type: OsType;
  memory: number;
  installedAt: number;
}

export type StorageKind = "opfs" | "folder";

export interface StorageStatus {
  kind: StorageKind;
  /** Human-readable location, e.g. "Folder: VanshVM" */
  label: string;
  /** false when a chosen folder needs the user to re-grant access */
  ready: boolean;
}

type Dir = FileSystemDirectoryHandle;
type PermDir = Dir & {
  queryPermission?(d: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission?(d: { mode: "readwrite" }): Promise<PermissionState>;
};

const ROOT_NAME = "VanshVM";
const MANIFEST = "vansh-vm.json";

export const supports = {
  opfs: () => typeof navigator !== "undefined" && !!navigator.storage?.getDirectory,
  folder: () => typeof window !== "undefined" && "showDirectoryPicker" in window,
};

/* ---------- tiny IndexedDB key/value store (remembers the chosen folder) ---------- */

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("vansh-vm", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function kv<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = run(db.transaction("kv", mode).objectStore("kv"));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}
const kvGet = <T>(key: string) => kv<T | undefined>("readonly", (s) => s.get(key));
const kvSet = (key: string, value: unknown) => kv("readwrite", (s) => s.put(value, key));
const kvDel = (key: string) => kv("readwrite", (s) => s.delete(key));

/* ---------- location ---------- */

async function chosenFolder(): Promise<PermDir | undefined> {
  try {
    return await kvGet<PermDir>("folder");
  } catch {
    return undefined;
  }
}

/** Resolves the directory that holds the Vansh VM files, or null if access is pending. */
async function getBase(
  askPermission: boolean,
): Promise<{ dir: Dir | null; kind: StorageKind; label: string }> {
  const folder = await chosenFolder();
  if (folder) {
    let perm = await folder.queryPermission?.({ mode: "readwrite" });
    if (perm !== "granted" && askPermission) {
      perm = await folder.requestPermission?.({ mode: "readwrite" });
    }
    const label = `Folder: ${folder.name}/${ROOT_NAME}`;
    return perm === "granted"
      ? { dir: await folder.getDirectoryHandle(ROOT_NAME, { create: true }), kind: "folder", label }
      : { dir: null, kind: "folder", label };
  }
  if (!supports.opfs()) throw new Error("This browser cannot store files locally for Vansh VM.");
  const root = await navigator.storage.getDirectory();
  return {
    dir: await root.getDirectoryHandle(ROOT_NAME, { create: true }),
    kind: "opfs",
    label: "Browser storage on this laptop",
  };
}

async function needBase(): Promise<Dir> {
  const base = await getBase(false);
  if (!base.dir) throw new Error("Vansh VM needs access to its folder again. Press RECONNECT.");
  return base.dir;
}

export async function getStorageStatus(askPermission = false): Promise<StorageStatus> {
  const base = await getBase(askPermission);
  return { kind: base.kind, label: base.label, ready: !!base.dir };
}

/** Lets the user pick a real folder on their laptop (Chromium browsers). */
export async function chooseFolder(): Promise<StorageStatus> {
  const picker = (
    window as unknown as {
      showDirectoryPicker(o: { mode: "readwrite"; id: string }): Promise<Dir>;
    }
  ).showDirectoryPicker;
  const handle = await picker.call(window, { mode: "readwrite", id: "vansh-vm" });
  await kvSet("folder", handle);
  return getStorageStatus(true);
}

export async function useBrowserStorage(): Promise<StorageStatus> {
  await kvDel("folder");
  return getStorageStatus();
}

/* ---------- manifest ---------- */

async function readManifest(dir: Dir): Promise<VmEntry[]> {
  try {
    const file = await (await dir.getFileHandle(MANIFEST)).getFile();
    const data: unknown = JSON.parse(await file.text());
    return Array.isArray(data) ? (data as VmEntry[]) : [];
  } catch {
    return [];
  }
}

async function writeManifest(dir: Dir, entries: VmEntry[]) {
  const w = await (await dir.getFileHandle(MANIFEST, { create: true })).createWritable();
  await w.write(JSON.stringify(entries, null, 2));
  await w.close();
}

export async function listVms(): Promise<VmEntry[]> {
  const dir = await needBase();
  const entries = await readManifest(dir);
  // Drop records whose image file was deleted outside the app.
  const alive: VmEntry[] = [];
  for (const e of entries) {
    try {
      await dir.getFileHandle(e.filename);
      alive.push(e);
    } catch {
      /* file missing */
    }
  }
  return alive;
}

/* ---------- install / load / remove ---------- */

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40) || "vm";

export async function installVm(
  file: File,
  meta: { name: string; type: OsType; memory: number },
  onProgress: (fraction: number) => void,
): Promise<VmEntry> {
  const dir = await needBase();

  try {
    await navigator.storage.persist?.();
    const { quota, usage } = await navigator.storage.estimate();
    if (quota && file.size > quota - (usage ?? 0) && !(await chosenFolder())) {
      throw new Error("Not enough free browser storage for this image. Choose a folder instead.");
    }
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("Not enough")) throw e;
  }

  const id = crypto.randomUUID().slice(0, 8);
  const ext = /\.[a-z0-9]{1,5}$/i.exec(file.name)?.[0].toLowerCase() ?? ".img";
  const filename = `${slug(meta.name)}-${id}${ext}`;

  const handle = await dir.getFileHandle(filename, { create: true });
  try {
    const writable = await handle.createWritable();
    const reader = file.stream().getReader();
    let done = 0;
    for (;;) {
      const { value, done: finished } = await reader.read();
      if (finished) break;
      await writable.write(value);
      done += value.byteLength;
      onProgress(file.size ? done / file.size : 1);
    }
    await writable.close();
  } catch (e) {
    await dir.removeEntry(filename).catch(() => undefined);
    throw e;
  }

  const entry: VmEntry = {
    id,
    filename,
    name: meta.name.trim() || file.name,
    size: file.size,
    type: meta.type,
    memory: meta.memory,
    installedAt: Date.now(),
  };
  const entries = await readManifest(dir);
  await writeManifest(dir, [...entries, entry]);
  return entry;
}

/** Returns the installed image as a lazily-read File. */
export async function getVmFile(id: string): Promise<File> {
  const dir = await needBase();
  const entry = (await readManifest(dir)).find((e) => e.id === id);
  if (!entry) throw new Error("This installed OS was not found in the Vansh VM folder.");
  try {
    return await (await dir.getFileHandle(entry.filename)).getFile();
  } catch {
    throw new Error(`Image file is missing from the Vansh VM folder:\n${entry.filename}`);
  }
}

export async function removeVm(id: string): Promise<void> {
  const dir = await needBase();
  const entries = await readManifest(dir);
  const entry = entries.find((e) => e.id === id);
  if (entry) await dir.removeEntry(entry.filename).catch(() => undefined);
  await writeManifest(
    dir,
    entries.filter((e) => e.id !== id),
  );
}
