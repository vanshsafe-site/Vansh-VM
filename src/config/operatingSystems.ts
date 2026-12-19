export type OsType = "iso" | "floppy" | "hd";

/** Where the boot image comes from. */
export type OsSource =
  | { kind: "url"; url: string } // bundled with the app (public/isos)
  | { kind: "installed"; id: string } // copied into the local Vansh VM folder
  | { kind: "file"; file: File }; // run once straight from disk, nothing copied

export interface OperatingSystem {
  id: string;
  name: string;
  description: string;
  source: OsSource;
  type: OsType;
  /** RAM in megabytes */
  memory?: number;
  default?: boolean;
}

/** Built-in machines. Everything else is uploaded/installed by the user. */
export const operatingSystems: OperatingSystem[] = [
  {
    id: "vansh-os",
    name: "Vansh OS",
    description: "The built-in Vansh VM operating system.",
    source: { kind: "url", url: "/isos/vansh-os.iso" },
    type: "iso",
    memory: 16,
    default: true,
  },
];

export const defaultOs = (operatingSystems.find((os) => os.default) ?? operatingSystems[0])!;
