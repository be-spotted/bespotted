import { centerAboveSheet, composerSheetStops } from "../../spots/composerSheetStops";
import { composerSheet } from "./composerSheetHeight";

// Starting to place a pin opens the form at once: there is no separate step.
export const placingWithForm =
  (setPlacing: (placing: boolean) => void, setComposer: (open: boolean) => void) => (next: boolean) => {
    setPlacing(next);
    if (next) setComposer(true);
  };

type FlyTarget = { center: [number, number]; zoom: number; duration: number };

// The shared flow flies to the new pin as the composer opens; the sheet then
// covers the lower part of the map, so the pin goes to the map above it.
export const cameraAboveComposer = (
  camera: { current: { flyTo: (target: FlyTarget) => unknown } | null },
  windowHeight: number,
  bottomUiInset: number,
) => ({
  current: {
    flyTo: (target: FlyTarget) =>
      camera.current?.flyTo({
        ...target,
        center: centerAboveSheet(
          target.center,
          target.zoom,
          composerSheet.height() ?? composerSheetStops(windowHeight, bottomUiInset).expanded,
        ),
      }),
  },
});
