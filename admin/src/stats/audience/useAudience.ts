import { useQuery } from "@tanstack/react-query";

import type { AdminApi } from "@shared/lib/api/adminApi";

import type { Range } from "../statsModel";
import { audienceQuery, contentQuery } from "../statsQueries";
import { audienceStats, contentStats } from "./audienceModel";
import { AUDIENCE_SAMPLE } from "./audienceSample";
import type { AudienceState, ContentState } from "./audienceTypes";

export function useAudience(admin: AdminApi, userId: string, range: Range, preview: boolean): AudienceState {
  const query = useQuery(audienceQuery(admin, userId, range));
  if (query.isPending) return { status: "loading" };
  if (query.isError) return { status: "error", error: query.error };
  if (!query.data.configured) {
    return preview ? { status: "ready", data: AUDIENCE_SAMPLE, sample: true } : { status: "unavailable" };
  }
  return { status: "ready", data: audienceStats(query.data.blocks), sample: false };
}

export function useContentStats(admin: AdminApi, userId: string, range: Range): ContentState {
  const query = useQuery(contentQuery(admin, userId, range));
  if (query.isPending) return { status: "loading" };
  if (query.isError) return { status: "error", error: query.error };
  return { status: "ready", data: contentStats(query.data) };
}
