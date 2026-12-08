import { AppearanceToggle, GalleryStrip } from "@/components/test/gallery";
import { usePanCamera } from "@/components/test/use-pan-camera";
import { useStore } from "@/lib/store";

export function TestView() {
  const theme = useStore((s) => s.settings.theme);
  const updateSettings = useStore((s) => s.updateSettings);
  const camera = usePanCamera();

  const setTheme = (next: "light" | "dark") => {
    if (next === theme) return;
    document.documentElement.classList.add("frost-theme-fade");
    window.setTimeout(() => {
      document.documentElement.classList.remove("frost-theme-fade");
    }, 320);
    updateSettings({ theme: next });
  };

  return (
    <div
      ref={camera.viewportRef}
      className="frost-viewport"
      data-testid="test-canvas"
      aria-label="Launch notes"
    >
      <div className="frost-toolbar" data-frost-control="">
        <p className="frost-toolbar-hint">Drag empty space to look around. Click a column to bring it over.</p>
        <div className="frost-toolbar-actions">
          <button
            type="button"
            className="frost-btn is-secondary"
            data-testid="show-all"
            onClick={() => camera.showAll()}
          >
            Show all
          </button>
          <AppearanceToggle theme={theme} onChange={setTheme} />
        </div>
      </div>
      <div ref={camera.worldRef} className="frost-strip">
        <GalleryStrip />
      </div>
    </div>
  );
}
