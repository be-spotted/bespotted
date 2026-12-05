import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { mdiMagnifyMinusOutline, mdiMagnifyPlusOutline } from "@mdi/js";

import type { AppLanguage } from "@shared/app/types";
import {
  CROP_ASPECT,
  CROP_OUTPUT,
  INITIAL_CROP_VIEW,
  MAX_CROP_ZOOM,
  MIN_CROP_ZOOM,
  clampView,
  displayScale,
  outputSize,
  rescaleView,
  sourceRect,
  zoomViewAt,
  type CropKind,
  type CropRect,
  type CropSize,
  type CropView,
} from "@shared/features/profile/cropMath";
import { CROP_COPY } from "@shared/i18n/cropCopy";

import { MdiIcon } from "../../ui/MdiIcon";
import { Button } from "../../ui/controls";
import { Dialog } from "../../ui/Dialog";
import { useCropGestures } from "./useCropGestures";

export type ProfileCropResult = Blob | null | "failed";
export type ProfileCropRequest = {
  kind: CropKind;
  src: string;
  finish: (result: ProfileCropResult) => void;
};

// JPEG at this quality keeps a 1500x500 cover far under the 10 MB upload limit.
const OUTPUT_QUALITY = 0.88;

const renderCrop = (image: HTMLImageElement, rect: CropRect, size: CropSize) =>
  new Promise<Blob | null>((resolve) => {
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) return resolve(null);
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, size.width, size.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(image, rect.x, rect.y, rect.width, rect.height, 0, 0, size.width, size.height);
    canvas.toBlob(resolve, "image/jpeg", OUTPUT_QUALITY);
  });

const focusableIn = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>("button, input, [tabindex='0']")].filter(
    (node) => !node.hasAttribute("disabled"),
  );

const trapTab = (event: KeyboardEvent, root: HTMLElement) => {
  const nodes = focusableIn(root);
  if (!nodes.length) return;
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  const inside = root.contains(document.activeElement);
  if (!inside || (event.shiftKey && document.activeElement === first)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
};

export function ImageCropDialog({
  request,
  language,
}: {
  request: ProfileCropRequest;
  language: AppLanguage;
}) {
  const copy = CROP_COPY[language];
  const { kind, src, finish } = request;
  const dialogRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const lastFrame = useRef<CropSize | null>(null);
  const [image, setImage] = useState<CropSize | null>(null);
  const [frame, setFrame] = useState<CropSize | null>(null);
  const [view, setView] = useState<CropView>(INITIAL_CROP_VIEW);
  const [saving, setSaving] = useState(false);
  const gestures = useCropGestures({ frameRef, image, frame, setView });

  useLayoutEffect(() => {
    const node = frameRef.current;
    if (!node) return;
    const measure = () => {
      const next = { width: node.clientWidth, height: node.clientHeight };
      if (!next.width || !next.height) return;
      const previous = lastFrame.current;
      if (previous?.width === next.width && previous.height === next.height) return;
      lastFrame.current = next;
      if (previous) setView((current) => rescaleView(current, previous, next));
      setFrame(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const cancel = () => {
    if (!saving) finish(null);
  };

  const save = async () => {
    const node = imageRef.current;
    if (!node || !image || !frame || saving) return;
    setSaving(true);
    const rect = sourceRect(view, image, frame);
    try {
      const blob = await renderCrop(node, rect, outputSize(rect, CROP_OUTPUT[kind]));
      finish(blob ?? "failed");
    } catch {
      finish("failed");
    }
  };

  const actions = useRef({ cancel, save });
  actions.current = { cancel, save };

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const onKey = (event: KeyboardEvent) => {
      const dialog = dialogRef.current;
      if (!dialog) return;
      if (event.key === "Tab") return trapTab(event, dialog);
      const confirm = event.key === "Enter" && !(event.target instanceof HTMLButtonElement);
      if (event.key !== "Escape" && !confirm) return;
      // Captured first so the escape chain does not also close the profile editor.
      event.preventDefault();
      event.stopImmediatePropagation();
      if (confirm) void actions.current.save();
      else actions.current.cancel();
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      if (previous && document.contains(previous)) previous.focus();
    };
  }, []);

  const shown = image && frame ? clampView(view, image, frame) : null;
  const scale = image && frame && shown ? displayScale(image, frame, shown.zoom) : 0;
  const imageStyle =
    image && shown
      ? {
          width: image.width * scale,
          height: image.height * scale,
          transform: `translate(calc(-50% + ${shown.offset.x}px), calc(-50% + ${shown.offset.y}px))`,
        }
      : { visibility: "hidden" as const };

  return (
    <Dialog title={kind === "avatar" ? copy.avatarTitle : copy.coverTitle} className="crop-dialog" onClose={cancel}>
      <div ref={dialogRef} className="crop-body">
        <div
          ref={frameRef}
          className={`crop-frame ${kind}`}
          style={{ aspectRatio: String(CROP_ASPECT[kind]) }}
          role="group"
          aria-label={copy.frame}
          tabIndex={0}
          data-autofocus
          {...gestures}
        >
          <img
            ref={imageRef}
            src={src}
            alt=""
            draggable={false}
            className="crop-image"
            style={imageStyle}
            onLoad={(event) =>
              setImage({
                width: event.currentTarget.naturalWidth,
                height: event.currentTarget.naturalHeight,
              })
            }
            onError={() => finish("failed")}
          />
        </div>
        <p className="md-body-small crop-hint">{copy.hint}</p>
        <div className="crop-zoom">
          <MdiIcon path={mdiMagnifyMinusOutline} size={20} />
          <input
            type="range"
            aria-label={copy.zoom}
            min={MIN_CROP_ZOOM}
            max={MAX_CROP_ZOOM}
            step={0.01}
            value={shown?.zoom ?? MIN_CROP_ZOOM}
            disabled={!shown}
            onChange={(event) => {
              const zoom = Number(event.currentTarget.value);
              if (image && frame) {
                setView((current) => zoomViewAt(current, zoom, { x: 0, y: 0 }, image, frame));
              }
            }}
          />
          <MdiIcon path={mdiMagnifyPlusOutline} size={20} />
        </div>
        <div className="dialog-actions">
          <Button mode="text" disabled={saving} onClick={cancel}>
            {copy.cancel}
          </Button>
          <Button
            mode="contained"
            loading={saving}
            disabled={saving || !shown}
            onClick={() => void save()}
          >
            {copy.save}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
