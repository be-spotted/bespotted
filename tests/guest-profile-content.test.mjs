import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/location-hook/loader.mjs", import.meta.url);

const { createRoot } = await import("./support/location-hook/react.mjs");
const { useProfileContent } = await import("../src/features/profile/useProfileContent.ts");
const { createProfilePaginationState } = await import("../src/features/profile/profilePagination.ts");
const { ApiRequestError } = await import("../src/lib/api/ApiRequestError.ts");
const { COPY } = await import("../src/i18n/copy.ts");

const tick = async (rounds = 8) => {
  for (let i = 0; i < rounds; i += 1) await new Promise((resolve) => setImmediate(resolve));
};

const profile = { id: "ala", handle: "ala", displayName: "Ala", mine: false, isFollowing: false, followsYou: false };
const spot = { id: "open", authorId: "ala", createdAt: "2026-11-15T10:00:00Z" };

function mount({ spotsPage, guestProfiles }) {
  const seen = { spots: null, snacks: [], missing: 0, calls: [] };
  const pagination = createProfilePaginationState();
  const root = createRoot(() =>
    useProfileContent({
      api: {
        users: {
          spotsPage: (...args) => {
            seen.calls.push(args);
            return spotsPage();
          },
          peoplePage: async () => [],
          followBack: async () => [],
        },
      },
      currentUserId: "",
      demo: false,
      effectiveUserAvatar: null,
      effectiveProfileBio: "",
      effectiveProfileDisplayName: "",
      effectiveProfileHandle: "",
      effectiveProfileStatus: "",
      effectiveUserCover: null,
      followingIds: new Set(),
      makeSpotWithMetrics: (item) => item,
      normalizeSpotList: (items) => items,
      profileContentLoading: false,
      profileContentRequestRef: { current: 0 },
      profileLoadMoreInFlightRef: { current: false },
      profileLoadingMore: false,
      profileOpen: true,
      profilePagination: pagination,
      profilePaginationProfileIdRef: { current: null },
      profilePaginationRef: { current: pagination },
      profileTab: "spots",
      readOnlyGuest: true,
      guestProfiles,
      onGuestProfilesMissing: () => {
        seen.missing += 1;
      },
      setProfileContentLoading: () => {},
      setProfileLoadingMore: () => {},
      setProfilePagination: () => {},
      setProfilePeople: () => {},
      setProfileSpots: (value) => {
        seen.spots = typeof value === "function" ? value([]) : value;
      },
      setSnack: (message) => seen.snacks.push(message),
      profileFromCacheMessage: "from cache",
      spotsWithMetrics: [],
      t: COPY.en,
      userName: "",
      viewingProfile: profile,
    }),
  );
  root.render();
  return { root, seen };
}

test("a guest reads a profile's posts through the public routes", async () => {
  const { root, seen } = mount({ spotsPage: async () => [spot], guestProfiles: true });
  await tick();
  assert.deepEqual(seen.calls[0][2], { guest: true });
  assert.deepEqual(seen.spots.map((item) => item.id), ["open"]);
  assert.equal(seen.missing, 0);
  root.unmount();
});

test("a backend without the public routes falls back quietly", async () => {
  // Production without the routes passes them to the signed-in API: 401.
  for (const status of [401, 404]) {
    const missing = () => Promise.reject(new ApiRequestError({ message: "missing", status }));
    const { root, seen } = mount({ spotsPage: missing, guestProfiles: true });
    await tick();
    assert.equal(seen.missing, 1, String(status));
    assert.deepEqual(seen.spots, []);
    assert.deepEqual(seen.snacks, []);
    root.unmount();
  }
});

test("without guest profiles (the mobile app) a guest loads nothing", async () => {
  const { root, seen } = mount({ spotsPage: async () => [spot], guestProfiles: false });
  await tick();
  assert.equal(seen.calls.length, 0);
  assert.deepEqual(seen.spots, []);
  root.unmount();
});
