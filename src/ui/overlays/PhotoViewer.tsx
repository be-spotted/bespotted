import { Image } from "expo-image";
import React, { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import { useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context";

import type { AppLanguage } from "../../app/types";
import { PHOTO_VIEWER_COPY } from "../../i18n/photoViewerCopy";
import { Icon, type IconName } from "../controls/Icon";
import { useMotion } from "../motion/motion";
import { duration, radius, space, type } from "../tokens/webTokens";
import { FullWindowModal } from "./FullWindowModal";
import { isLoadedPage } from "./photoViewerMath";
import { usePhotoViewerGestures } from "./usePhotoViewerGestures";
import { mediaColors } from "../tokens/fixedColors";
import { cachedMediaSource, signedMediaExpiry, stableMediaCacheKey } from "../../lib/mediaUrl";

// `sources` holds every picture in order (the originals) and `index` the one
// to show first. `copies` holds, per picture, its smaller copies from the
// largest: shown when the original does not load, for a list kept on the
// device whose original address lapsed while a copy is still stored.
export type ViewerPhoto = {
  sources: readonly string[];
  copies?: readonly (readonly string[])[];
  index?: number;
  alt: string;
  language: AppLanguage;
};

// photoViewer.css: opaque black in every theme, so nothing of the post reads
// through; white controls on a dark disc.
const VIEWER = {
  background: mediaColors.backdrop,
  control: mediaColors.control,
  onControl: mediaColors.onMedia,
  failed: mediaColors.failed,
  button: 44,
} as const;

// The open state of one viewer: what opens it and the element to render.
export function usePhotoViewer() {
  const [photo, setPhoto] = useState<ViewerPhoto | null>(null);
  const close = useCallback(() => setPhoto(null), []);
  return { photo, open: setPhoto, close };
}

// webapp/src/ui/PhotoViewer.tsx: a photo, or a post's photos, over the whole
// screen. Swipe between them, pinch or double tap to zoom, drag down or tap
// to close. Back closes the viewer only, as one layer.
export function PhotoViewer({ photo, onClose }: { photo: ViewerPhoto | null; onClose: () => void }) {
  const { reduced } = useMotion();
  if (!photo || !photo.sources.length) return null;
  return (
    <FullWindowModal animationType={reduced ? "none" : "fade"} onRequestClose={onClose}>
      <PhotoViewerBody key={`${photo.index ?? 0}:${photo.sources.join("|")}`} photo={photo} onClose={onClose} />
    </FullWindowModal>
  );
}

function PhotoViewerBody({ photo, onClose }: { photo: ViewerPhoto; onClose: () => void }) {
  const frame = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  const { reduced } = useMotion();
  const copy = PHOTO_VIEWER_COPY[photo.language];
  const count = photo.sources.length;
  const [index, setIndex] = useState(() => Math.min(Math.max(0, photo.index ?? 0), count - 1));
  const box = useMemo(() => ({ width: frame.width, height: frame.height }), [frame.width, frame.height]);
  const { gesture, stripStyle, zoomStyle, backdropStyle } = usePhotoViewerGestures({
    box,
    count,
    index,
    reduced,
    onIndex: setIndex,
    onClose,
  });
  const several = count > 1;
  const step = (delta: number) => setIndex((value) => Math.min(count - 1, Math.max(0, value + delta)));
  const top = insets.top + space[3];

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: VIEWER.background }, backdropStyle]} />
      <GestureDetector gesture={gesture}>
        <View accessibilityViewIsModal accessibilityLabel={photo.alt} style={{ flex: 1, overflow: "hidden" }}>
          <Animated.View style={[{ width: box.width * count, height: box.height, flexDirection: "row" }, stripStyle]}>
            {photo.sources.map((source, page) => (
              <View key={`${page}:${source}`} style={{ width: box.width, height: box.height }}>
                {isLoadedPage(page, index) ? (
                  <Animated.View style={[{ flex: 1 }, page === index ? zoomStyle : null]}>
                    <ViewerImage uris={[source, ...(photo.copies?.[page] ?? [])]} alt={photo.alt} full={page === index} fadeMs={reduced ? 0 : duration.fast} />
                  </Animated.View>
                ) : null}
              </View>
            ))}
          </Animated.View>
        </View>
      </GestureDetector>
      <ViewerButton icon="close" label={copy.close} onPress={onClose} style={{ top, right: space[3] }} />
      {several ? (
        <>
          <View
            accessibilityLiveRegion="polite"
            style={{
              position: "absolute",
              top: top + 10,
              alignSelf: "center",
              paddingHorizontal: 10,
              paddingVertical: 2,
              borderRadius: radius.pill,
              backgroundColor: VIEWER.control,
            }}
          >
            <Text style={[type.label, { color: VIEWER.onControl }]}>{`${index + 1} / ${count}`}</Text>
          </View>
          {index > 0 ? (
            <ViewerButton icon="chevron-left" label={copy.previous} onPress={() => step(-1)} style={{ top: box.height / 2 - 24, left: space[3] }} />
          ) : null}
          {index < count - 1 ? (
            <ViewerButton icon="chevron-right" label={copy.next} onPress={() => step(1)} style={{ top: box.height / 2 - 24, right: space[3] }} />
          ) : null}
        </>
      ) : null}
    </GestureHandlerRootView>
  );
}

function ViewerImage({ uris, alt, full, fadeMs }: { uris: readonly string[]; alt: string; full: boolean; fadeMs: number }) {
  const [attempt, setAttempt] = useState(0);
  const uri = uris[attempt];
  // A signed address is stored by its path, as everywhere in the app, so a
  // lapsed one still shows the stored picture; any other address may name
  // its picture in the query (ui/lists/Avatar.tsx).
  const signed = !!uri && signedMediaExpiry(uri) !== null;
  if (!uri) {
    return (
      <View accessible accessibilityRole="image" accessibilityLabel={alt} style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <Icon name="image-off-outline" size={32} color={VIEWER.failed} />
      </View>
    );
  }
  return (
    <Image
      accessible
      accessibilityRole="image"
      accessibilityLabel={alt}
      accessibilityIgnoresInvertColors
      source={signed ? cachedMediaSource(uri) : { uri }}
      cachePolicy="memory-disk"
      contentFit="contain"
      // The photo in view is decoded at its own size, not the screen's: a
      // zoomed photo otherwise scales up a screen-sized bitmap and looks soft
      // (device test F16). Its neighbours stay screen-sized to spare memory.
      allowDownscaling={!full}
      recyclingKey={signed ? stableMediaCacheKey(uri) : uri}
      // Shown once decoded, with a short fade (webapp photoViewer.css .ready).
      transition={fadeMs}
      onError={() => setAttempt((current) => current + 1)}
      style={{ flex: 1 }}
    />
  );
}

function ViewerButton({
  icon,
  label,
  onPress,
  style,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  style: { top: number; left?: number; right?: number };
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={2}
      style={({ pressed }) => ({
        position: "absolute",
        ...style,
        width: VIEWER.button,
        height: VIEWER.button,
        borderRadius: VIEWER.button / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: VIEWER.control,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Icon name={icon} size={24} color={VIEWER.onControl} />
    </Pressable>
  );
}
