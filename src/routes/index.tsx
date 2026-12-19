import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Header } from "@/components/Header";
import { Emulator, type EmulatorHandle, type VmState } from "@/components/Emulator";
import { VmControls } from "@/components/VmControls";
import { Library } from "@/components/Library";
import { StatusBar } from "@/components/StatusBar";
import { MobileKeyboard } from "@/components/MobileKeyboard";
import { defaultOs, type OperatingSystem } from "@/config/operatingSystems";
import { DEBUG } from "@/emulator/emulatorConfig";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Vansh VM" },
      {
        name: "description",
        content:
          "Vansh VM is a browser-based x86 virtual machine. Upload a lightweight ISO, install it locally, and boot it any time.",
      },
      { property: "og:title", content: "Vansh VM" },
      {
        property: "og:description",
        content: "Upload a lightweight ISO, install it locally, and boot it in your browser.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: VanshVm,
});

function VanshVm() {
  const [os, setOs] = useState<OperatingSystem>(defaultOs);
  const [state, setState] = useState<VmState>("STOPPED");
  const [error, setError] = useState<string | null>(null);
  const [keyboard, setKeyboard] = useState(false);
  const vm = useRef<EmulatorHandle>(null);
  const stage = useRef<HTMLDivElement>(null);

  const changeOs = (next: OperatingSystem) => {
    vm.current?.destroy();
    setError(null);
    setOs(next);
  };

  const fullscreen = () => {
    const el = stage.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  };

  return (
    <main className="vb-app">
      <Header />

      <div className="vb-stage" ref={stage} onClick={() => vm.current?.focus()}>
        <Emulator ref={vm} os={os} state={state} onState={setState} onError={setError} />
      </div>

      <VmControls
        state={state}
        onStart={() => void vm.current?.start()}
        onStop={() => vm.current?.stop()}
        onReset={() => vm.current?.reset()}
        onKeyboard={() => setKeyboard((k) => !k)}
        onFullscreen={fullscreen}
      />

      <StatusBar os={os} state={state} error={error} />

      {keyboard && (
        <MobileKeyboard
          onKeys={(codes) => vm.current?.sendScancodes(codes)}
          onClose={() => setKeyboard(false)}
        />
      )}

      <Library current={os} onSelect={changeOs} locked={state === "RUNNING"} />

      {DEBUG && (
        <pre className="vb-debug">
          {JSON.stringify({ os: os.id, source: os.source.kind, state }, null, 1)}
        </pre>
      )}

      <footer className="vb-footer">Vansh VM v0.2</footer>
    </main>
  );
}
