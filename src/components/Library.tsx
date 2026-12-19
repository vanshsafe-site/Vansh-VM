import { useCallback, useEffect, useRef, useState } from "react";
import {
  defaultOs,
  operatingSystems,
  type OperatingSystem,
  type OsType,
} from "@/config/operatingSystems";
import { MEMORY_OPTIONS, UPLOAD_MEMORY_MB } from "@/emulator/emulatorConfig";
import {
  chooseFolder,
  getStorageStatus,
  installVm,
  listVms,
  removeVm,
  supports,
  useBrowserStorage,
  type StorageStatus,
  type VmEntry,
} from "@/storage/vmStore";

interface Props {
  current: OperatingSystem;
  onSelect: (os: OperatingSystem) => void;
  /** true while a VM is running: switching is locked */
  locked: boolean;
}

const LAST_KEY = "vansh-vm:last";

const entryToOs = (e: VmEntry): OperatingSystem => ({
  id: e.id,
  name: e.name,
  description: `Installed locally (${formatSize(e.size)}).`,
  source: { kind: "installed", id: e.id },
  type: e.type,
  memory: e.memory,
});

function formatSize(bytes: number) {
  return bytes >= 1e9
    ? `${(bytes / 1e9).toFixed(2)} GB`
    : `${Math.max(1, Math.round(bytes / 1e6))} MB`;
}

function guessType(file: File): OsType {
  const n = file.name.toLowerCase();
  if (n.endsWith(".iso")) return "iso";
  if (/\.(flp|vfd)$/.test(n) || (n.endsWith(".img") && file.size <= 2949120)) return "floppy";
  if (/\.(img|raw|dsk|hdd|bin)$/.test(n)) return "hd";
  return "iso";
}

export function Library({ current, onSelect, locked }: Props) {
  const [entries, setEntries] = useState<VmEntry[]>([]);
  const [storage, setStorage] = useState<StorageStatus | null>(null);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<OsType>("iso");
  const [memory, setMemory] = useState(UPLOAD_MEMORY_MB);
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async (select = true) => {
    try {
      const status = await getStorageStatus();
      setStorage(status);
      setStorageError(null);
      if (!status.ready) {
        setEntries([]);
        return;
      }
      const list = await listVms();
      setEntries(list);
      const last = localStorage.getItem(LAST_KEY);
      const saved = list.find((e) => e.id === last);
      if (select && saved) onSelect(entryToOs(saved));
    } catch (e) {
      setStorageError(e instanceof Error ? e.message : "Local storage is unavailable.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const pick = (f: File | null | undefined) => {
    if (!f) return;
    setFile(f);
    setName(f.name.replace(/\.[^.]+$/, ""));
    setType(guessType(f));
    setMessage(null);
  };

  const select = (os: OperatingSystem) => {
    if (locked) return;
    if (os.source.kind === "installed") localStorage.setItem(LAST_KEY, os.id);
    onSelect(os);
  };

  const runNow = () => {
    if (!file) return;
    onSelect({
      id: `tmp-${file.name}`,
      name: name.trim() || file.name,
      description: "Running directly from your file. Not installed.",
      source: { kind: "file", file },
      type,
      memory,
    });
    setMessage("Loaded. Press START.");
  };

  const install = async () => {
    if (!file) return;
    setMessage(null);
    setProgress(0);
    try {
      const entry = await installVm(file, { name, type, memory }, setProgress);
      setEntries((list) => [...list, entry]);
      setFile(null);
      if (input.current) input.current.value = "";
      localStorage.setItem(LAST_KEY, entry.id);
      onSelect(entryToOs(entry));
      setMessage(`${entry.name} installed. Press START.`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Install failed.");
    } finally {
      setProgress(null);
    }
  };

  const remove = async (e: VmEntry) => {
    if (locked || !window.confirm(`Delete ${e.name} from your Vansh VM folder?`)) return;
    await removeVm(e.id);
    setEntries((list) => list.filter((x) => x.id !== e.id));
    if (current.id === e.id) onSelect(defaultOs);
  };

  const storageAction = async (fn: () => Promise<StorageStatus>) => {
    try {
      await fn();
      await refresh(false);
    } catch (e) {
      // Cancelling the folder picker throws AbortError: not worth showing.
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        setStorageError(e instanceof Error ? e.message : "Could not change location.");
      }
    }
  };

  const busy = progress !== null;

  return (
    <section className="vb-lib">
      <h2 className="vb-h">MACHINES</h2>
      <ul className="vb-list">
        {[...operatingSystems, ...entries.map(entryToOs)].map((os) => {
          const entry = entries.find((e) => e.id === os.id);
          return (
            <li key={os.id} className={os.id === current.id ? "vb-item vb-item-on" : "vb-item"}>
              <button className="vb-pick" disabled={locked} onClick={() => select(os)}>
                <b>{os.name}</b>
                <span>{entry ? `${formatSize(entry.size)} | ${entry.memory} MB` : "built-in"}</span>
              </button>
              {entry && (
                <button
                  className="vb-btn vb-del"
                  disabled={locked}
                  onClick={() => void remove(entry)}
                >
                  DELETE
                </button>
              )}
            </li>
          );
        })}
        {current.source.kind === "file" && (
          <li className="vb-item vb-item-on">
            <span className="vb-pick">
              <b>{current.name}</b>
              <span>temporary (not installed)</span>
            </span>
          </li>
        )}
      </ul>

      <h2 className="vb-h">ADD OPERATING SYSTEM</h2>
      <div
        className={drag ? "vb-drop vb-drop-on" : "vb-drop"}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          pick(e.dataTransfer.files[0]);
        }}
      >
        <input
          ref={input}
          type="file"
          accept=".iso,.img,.dsk,.flp,.vfd,.raw,.bin"
          hidden
          onChange={(e) => pick(e.target.files?.[0])}
        />
        <button className="vb-btn" disabled={busy} onClick={() => input.current?.click()}>
          UPLOAD ISO / IMAGE
        </button>
        <p>
          {file
            ? `${file.name} (${formatSize(file.size)})`
            : "or drop a lightweight 32-bit ISO here"}
        </p>
      </div>

      {file && (
        <div className="vb-form">
          <label>
            Name
            <input
              className="vb-select"
              value={name}
              disabled={busy}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Type
            <select
              className="vb-select"
              value={type}
              disabled={busy}
              onChange={(e) => setType(e.target.value as OsType)}
            >
              <option value="iso">CD / ISO</option>
              <option value="floppy">Floppy</option>
              <option value="hd">Hard disk image</option>
            </select>
          </label>
          <label>
            RAM
            <select
              className="vb-select"
              value={memory}
              disabled={busy}
              onChange={(e) => setMemory(Number(e.target.value))}
            >
              {MEMORY_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m} MB
                </option>
              ))}
            </select>
          </label>
          <div className="vb-controls">
            <button className="vb-btn" disabled={busy || locked} onClick={runNow}>
              RUN NOW
            </button>
            <button
              className="vb-btn"
              disabled={busy || !storage?.ready}
              onClick={() => void install()}
            >
              INSTALL NOW
            </button>
          </div>
          {busy && (
            <div
              className="vb-bar"
              role="progressbar"
              aria-valuenow={Math.round((progress ?? 0) * 100)}
            >
              <div style={{ width: `${Math.round((progress ?? 0) * 100)}%` }} />
            </div>
          )}
        </div>
      )}
      {message && <p className="vb-msg">{message}</p>}

      <h2 className="vb-h">STORAGE</h2>
      <p className="vb-msg">{storage ? storage.label : "Checking..."}</p>
      <div className="vb-controls">
        {storage && !storage.ready && (
          <button
            className="vb-btn"
            onClick={() => void storageAction(() => getStorageStatus(true))}
          >
            RECONNECT FOLDER
          </button>
        )}
        {supports.folder() && (
          <button
            className="vb-btn"
            disabled={busy}
            onClick={() => void storageAction(chooseFolder)}
          >
            CHOOSE FOLDER
          </button>
        )}
        {storage?.kind === "folder" && (
          <button
            className="vb-btn"
            disabled={busy}
            onClick={() => void storageAction(useBrowserStorage)}
          >
            USE BROWSER STORAGE
          </button>
        )}
      </div>
      {storageError && <pre className="vb-error">{storageError}</pre>}
    </section>
  );
}
