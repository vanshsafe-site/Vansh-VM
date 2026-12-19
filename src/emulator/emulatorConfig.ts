import type { OperatingSystem } from "@/config/operatingSystems";

/** Turn DEBUG on to surface extra emulator information in the UI. */
export const DEBUG = false;

export const EMULATOR_ASSETS = {
  wasm: "/emulator/v86.wasm",
  bios: "/emulator/seabios.bin",
  vgaBios: "/emulator/vgabios.bin",
  lib: "/emulator/libv86.mjs",
};

export const MEMORY_OPTIONS = [16, 32, 64, 128, 256, 512];

export const DEFAULT_MEMORY_MB = 16;
/** RAM suggested for uploaded operating systems. */
export const UPLOAD_MEMORY_MB = 128;
export const VGA_MEMORY_MB = 8;

const MB = 1024 * 1024;

/** A boot image ready to hand to the emulator. */
export type ResolvedImage = { url: string } | { file: File };

export function buildV86Options(
  os: OperatingSystem,
  image: ResolvedImage,
  screenContainer: HTMLElement,
) {
  const memory = (os.memory ?? DEFAULT_MEMORY_MB) * MB;

  // v86 reads a File lazily from disk, so large ISOs are never fully loaded into RAM.
  const media = "file" in image ? { buffer: image.file } : { url: image.url };
  const slot = os.type === "floppy" ? "fda" : os.type === "hd" ? "hda" : "cdrom";

  return {
    wasm_path: EMULATOR_ASSETS.wasm,
    memory_size: memory,
    vga_memory_size: VGA_MEMORY_MB * MB,
    bios: { url: EMULATOR_ASSETS.bios }, // SeaBIOS
    vga_bios: { url: EMULATOR_ASSETS.vgaBios },
    screen_container: screenContainer,
    autostart: true,
    disable_speaker: true,
    [slot]: media,
  };
}
