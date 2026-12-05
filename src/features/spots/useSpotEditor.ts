import type React from "react";
import { useEffect, useRef } from "react";

import type {
  AppLanguage,
  PickedMediaAsset,
  Spot,
  SpotVisibility,
  SpotWithMetrics,
} from "../../app/types";
import type { AnalyticsProperties } from "../../lib/analytics";
import { eventExpiresAt, eventStartOf } from "./eventTime";
import { closestTtl, editedSpotTtlHours, type SpotTtlOption } from "./spotTtl";
import { prepareSpotTopics } from "./topics";
import {
  ApiRequestError,
  isMediaRejection,
  userErrorMessage,
} from "../../lib/api/ApiRequestError";
import type { BespottedApi } from "../../lib/api/client";
import { MAP_COPY } from "../map/mapCopy";
import type { SpotComposerError, SpotDraft, SpotSubmissionState } from "./useSpotDraft";

export type SpotEditorContext = {
  AsyncStorage: { setItem: (key: string, value: string) => Promise<void> };
  DEMO_STORE: string;
  SPOT_TTL_OPTIONS: SpotTtlOption[];
  api: BespottedApi;
  canInteract: (reason: string) => boolean;
  caption: string;
  composer: boolean;
  demo: boolean;
  editingSpot: SpotWithMetrics | null;
  isLocalOnlySpot: (spot: Spot) => boolean;
  isMeetup: boolean;
  language: AppLanguage;
  loadHubs: () => Promise<unknown> | void;
  loadSpotDraft: (draft: Partial<SpotDraft> & { coordinate: [number, number] }) => void;
  makeSpotWithMetrics: (spot: Spot) => SpotWithMetrics;
  meetupAt: string;
  /** Set only by a composer with an event time picker; the mobile one sends text. */
  meetupStartsAt?: string | null;
  normalizeSpotList: (spots: Spot[]) => Spot[];
  profileSpots: SpotWithMetrics[];
  resetComposerDraft: () => void;
  setCaption: React.Dispatch<React.SetStateAction<string>>;
  setCaptionTouched: React.Dispatch<React.SetStateAction<boolean>>;
  setComposer: React.Dispatch<React.SetStateAction<boolean>>;
  setComposerError: React.Dispatch<React.SetStateAction<SpotComposerError | null>>;
  setEditingSpot: React.Dispatch<React.SetStateAction<SpotWithMetrics | null>>;
  setIsMeetup: React.Dispatch<React.SetStateAction<boolean>>;
  setMedia: React.Dispatch<React.SetStateAction<string | null>>;
  setMediaAsset: React.Dispatch<React.SetStateAction<PickedMediaAsset | null>>;
  setMeetupAt: React.Dispatch<React.SetStateAction<string>>;
  setProfileSpots: React.Dispatch<React.SetStateAction<SpotWithMetrics[]>>;
  setReplying: React.Dispatch<React.SetStateAction<SpotWithMetrics | null>>;
  setSaving: React.Dispatch<React.SetStateAction<boolean>>;
  setSelected: React.Dispatch<React.SetStateAction<SpotWithMetrics | null>>;
  setSnack: React.Dispatch<React.SetStateAction<string>>;
  setSpotTtlHours: React.Dispatch<React.SetStateAction<number>>;
  setSpotVisibility: React.Dispatch<React.SetStateAction<SpotVisibility>>;
  setSpots: React.Dispatch<React.SetStateAction<Spot[]>>;
  setTopics: React.Dispatch<React.SetStateAction<string>>;
  setSubmissionState: React.Dispatch<React.SetStateAction<SpotSubmissionState>>;
  spotTtlHours: number;
  spotVisibility: SpotVisibility;
  spots: Spot[];
  t: {
    composerCaptionRequired: string;
    mediaRejected: string;
    tooManyTopics: string;
    topicsTooLong: string;
  };
  topics: string;
  track: (event: string, properties?: AnalyticsProperties) => void;
  writeSpotCache: (spots: Spot[]) => Promise<void>;
  publish?: () => Promise<void>;
  openSpotEditor?: (spot: SpotWithMetrics) => void;
};

export function useSpotEditor(ctx: SpotEditorContext) {
  const copy = MAP_COPY[ctx.language];
  const openedTtlHours = useRef<number | null>(null);
  const openSpotEditor = (spot: SpotWithMetrics) => {
    if (!ctx.canInteract("edit_spot")) return;
    if (!spot.mine && !ctx.demo) {
      ctx.setSnack(copy.spotEditOnlyOwn);
      return;
    }
    openedTtlHours.current = closestTtl(spot, ctx.SPOT_TTL_OPTIONS);
    // An old official post keeps its start as ISO text; a picker takes it over
    // while it is still ahead, so saving does not trip the future check.
    const timed = ctx.meetupStartsAt !== undefined;
    const known = eventStartOf(spot);
    const start =
      timed && known !== null && (spot.meetupStartsAt || known > Date.now())
        ? new Date(known).toISOString()
        : null;
    const textIsStart = start !== null && !spot.meetupStartsAt;
    ctx.setEditingSpot(spot);
    ctx.loadSpotDraft({
      coordinate: [spot.longitude, spot.latitude],
      caption: spot.caption,
      topics: spot.topics ?? "",
      isMeetup: spot.isMeetup,
      meetupAt: textIsStart ? "" : (spot.meetupAt ?? ""),
      meetupStartsAt: start,
      ttlHours: openedTtlHours.current,
      visibility: spot.visibility ?? "public",
      media: null,
      mediaAsset: null,
    });
    ctx.setSelected(null);
    ctx.setReplying(null);
    ctx.setComposer(true);
  };

  const saveSpotEdit = async () => {
    const spot = ctx.editingSpot;
    if (!spot || !ctx.canInteract("edit_spot")) return;
    const caption = ctx.caption.trim();
    if (!caption) {
      ctx.setCaptionTouched(true);
      ctx.setComposerError({
        code: "validation_error",
        field: "caption",
        message: ctx.t.composerCaptionRequired,
        retryable: false,
      });
      return;
    }
    if (ctx.isMeetup && !spot.isMeetup && !spot.mediaUrl && !spot.imageUrl) {
      ctx.setComposerError({
        code: "validation_error",
        field: "media",
        message: copy.publishEventMediaRequired,
        retryable: false,
      });
      return;
    }
    const prepared = prepareSpotTopics(ctx.topics);
    if (prepared.error) {
      ctx.setComposerError({
        code: "validation_error",
        field: "topics",
        message: prepared.error === "too_many" ? ctx.t.tooManyTopics : ctx.t.topicsTooLong,
        retryable: false,
      });
      return;
    }
    const topics = prepared.normalized;
    const timed = ctx.meetupStartsAt !== undefined;
    const startsAt = timed && ctx.isMeetup ? (ctx.meetupStartsAt ?? null) : null;
    // A real time replaces the old text, as the editor says.
    const meetupAt = ctx.isMeetup && !startsAt ? ctx.meetupAt.trim() || null : null;
    const ttlHours = startsAt
      ? undefined
      : editedSpotTtlHours(spot, openedTtlHours.current, ctx.spotTtlHours);

    ctx.setSaving(true);
    try {
      let updated: Spot;
      if (ctx.demo || ctx.isLocalOnlySpot(spot)) {
        const original = ctx.spots.find((item) => item.id === spot.id) ?? spot;
        updated = {
          ...original,
          caption,
          topics,
          isMeetup: ctx.isMeetup,
          meetupAt,
          meetupStartsAt: startsAt,
          expiresAt: startsAt
            ? new Date(eventExpiresAt(new Date(startsAt).getTime(), Date.now())).toISOString()
            : ttlHours === undefined
              ? original.expiresAt
              : new Date(Date.now() + ttlHours * 3_600_000).toISOString(),
          visibility: ctx.spotVisibility,
        };
      } else {
        updated = await ctx.api.spots.update(spot.id, {
          caption,
          topics,
          isMeetup: ctx.isMeetup,
          meetupAt,
          ...(timed ? { meetupStartsAt: startsAt } : {}),
          ttlHours,
          visibility: ctx.spotVisibility,
        });
      }

      const withMetrics = ctx.makeSpotWithMetrics(updated);
      ctx.setSpots((current) => {
        const next = ctx.normalizeSpotList([
          updated,
          ...current.filter((item) => item.id !== updated.id),
        ]);
        if (ctx.demo) {
          const mine = next.filter((item) => item.authorId === "demo-user");
          void ctx.AsyncStorage.setItem(ctx.DEMO_STORE, JSON.stringify(mine));
        } else {
          void ctx.writeSpotCache(next);
        }
        return next;
      });
      ctx.setProfileSpots((current) =>
        current.map((item) => (item.id === updated.id ? withMetrics : item)),
      );
      ctx.track("spot_edited", {
        caption_length: updated.caption.length,
        is_meetup: updated.isMeetup,
        ttl_hours: ctx.spotTtlHours,
        visibility: updated.visibility ?? "public",
      });
      ctx.resetComposerDraft();
      ctx.setEditingSpot(null);
      ctx.setComposer(false);
      ctx.setSelected(withMetrics);
      ctx.setSnack(copy.spotEditSaved);
      void ctx.loadHubs();
    } catch (error: unknown) {
      if (error instanceof ApiRequestError) {
        const unavailable = error.code === "moderation_unavailable";
        const blocked = error.code === "moderation_blocked";
        ctx.setSubmissionState(unavailable ? "unavailable" : blocked ? "blocked" : "failed");
        if (error.field === "caption") ctx.setCaptionTouched(true);
        ctx.setComposerError({
          code: error.code ?? "request_failed",
          field: error.field,
          message: isMediaRejection(error)
            ? ctx.t.mediaRejected
            : userErrorMessage(error, copy.spotEditSaveFailed, ctx.language),
          retryable: error.retryable,
        });
      } else {
        ctx.setSubmissionState("failed");
        ctx.setComposerError({
          code: "request_failed",
          field: null,
          message: userErrorMessage(error, copy.spotEditSaveFailed, ctx.language),
          retryable: true,
        });
      }
    } finally {
      ctx.setSaving(false);
    }
  };

  useEffect(() => {
    if (!ctx.composer && ctx.editingSpot) ctx.setEditingSpot(null);
  }, [ctx.composer, ctx.editingSpot, ctx.setEditingSpot]);

  ctx.openSpotEditor = openSpotEditor;
  if (ctx.editingSpot) ctx.publish = saveSpotEdit;
}
