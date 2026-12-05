import { Image as CachedImage } from "expo-image";
import React from "react";
import { Image, StyleSheet, Text, View } from "react-native";

import type { AppLanguage, SpotWithMetrics } from "../../../app/types";
import { mediaUrlFor } from "../../../lib/media";
import { cachedMediaSource } from "../../../lib/mediaUrl";
import { PIN_PICTURE_RADIUS, SPOT_PIN, spotPinFrameName, spotPinLook } from "../spotPin";
import { SPOT_PIN_SCALE, spotPinProperties } from "../spotPinFeatures";
import { pinPictureKey, pinShowsPicture } from "./pinPictures";
import { SPOT_PIN_SPRITES } from "./spotPinSprites";

export const PIN_WIDTH = SPOT_PIN.WIDTH * SPOT_PIN_SCALE;
export const PIN_HEIGHT = SPOT_PIN.HEIGHT * SPOT_PIN_SCALE;
// Scaled from here, a pin grows or sinks from its tip.
export const PIN_TIP_ORIGIN = `50% ${(SPOT_PIN.TIP / SPOT_PIN.HEIGHT) * 100}%`;
// The middle of the pin's disk, from its top.
export const PIN_DISK_TOP = (SPOT_PIN.TIP - SPOT_PIN.MIDDLE) * SPOT_PIN_SCALE;
const PICTURE = PIN_PICTURE_RADIUS * 2 * SPOT_PIN_SCALE;

type SpriteName = keyof typeof SPOT_PIN_SPRITES;

// The same drawing the map's layers show, so the swap cannot be seen: the
// letter pin, the picture over its face and the frame over the picture.
export function PinDrawing({ spot, now, language, letter = false }: { spot: SpotWithMetrics; now: number; language: AppLanguage; letter?: boolean }) {
  const look = spotPinLook(spot, now, language);
  const { pinImage, pinText, pinTextColor, pinTextSize, pinBadge } = spotPinProperties(look, [0, 0]);
  const picture = !letter && pinShowsPicture(look) && pinPictureKey(spot.pinPictureUrl) ? mediaUrlFor(spot.pinPictureUrl) : null;
  return (
    <View style={styles.pin}>
      <Image source={SPOT_PIN_SPRITES[pinImage as SpriteName]} style={styles.pinImage} />
      {pinText ? (
        <View style={styles.pinTextBox}>
          <Text style={[styles.pinText, { color: pinTextColor, fontSize: pinTextSize }]}>{pinText}</Text>
        </View>
      ) : null}
      {picture ? (
        <>
          <CachedImage source={cachedMediaSource(picture)} cachePolicy="memory-disk" contentFit="cover" style={styles.picture} />
          <Image source={SPOT_PIN_SPRITES[spotPinFrameName(look.kind, look.life) as SpriteName]} style={styles.pinImage} />
        </>
      ) : null}
      {pinBadge ? <Image source={SPOT_PIN_SPRITES[pinBadge as SpriteName]} style={styles.pinBadge} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pin: { width: PIN_WIDTH, height: PIN_HEIGHT },
  pinImage: { position: "absolute", left: 0, top: 0, width: PIN_WIDTH, height: PIN_HEIGHT },
  picture: {
    position: "absolute",
    width: PICTURE,
    height: PICTURE,
    left: (PIN_WIDTH - PICTURE) / 2,
    top: (SPOT_PIN.TIP - SPOT_PIN.MIDDLE) * SPOT_PIN_SCALE - PICTURE / 2,
  },
  pinTextBox: {
    position: "absolute",
    left: 0,
    right: 0,
    top: (SPOT_PIN.TIP - SPOT_PIN.MIDDLE) * SPOT_PIN_SCALE - 12,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  pinText: { fontWeight: "700", includeFontPadding: false },
  pinBadge: {
    position: "absolute",
    width: SPOT_PIN.BADGE_EDGE * 2 * SPOT_PIN_SCALE,
    height: SPOT_PIN.BADGE_EDGE * 2 * SPOT_PIN_SCALE,
    left: (SPOT_PIN.WIDTH / 2 + SPOT_PIN.BADGE_X - SPOT_PIN.BADGE_EDGE) * SPOT_PIN_SCALE,
    top: (SPOT_PIN.TIP - SPOT_PIN.MIDDLE + SPOT_PIN.BADGE_Y - SPOT_PIN.BADGE_EDGE) * SPOT_PIN_SCALE,
  },
});
