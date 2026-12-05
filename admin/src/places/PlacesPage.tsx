import { useState } from "react";

import { clampHubRadius } from "@shared/features/map/hubCircle";
import { userErrorMessage } from "@shared/lib/api/ApiRequestError";
import type { PlaceHubsApi } from "@shared/lib/api/placeHubsApi";
import type { ApiRequest } from "@shared/lib/api/request";

import { COPY } from "../copy";
import { ConfirmStep } from "../decision/ConfirmStep";
import { Button } from "../ui/Button";
import { PageHeader } from "../ui/PageHeader";
import { EmptyState, ErrorState, LoadingList, Notice } from "../ui/States";
import { HubForm } from "./HubForm";
import { draftOfHub, emptyHubDraft, hubDraftErrors, type HubDraft } from "./hubRules";
import { coordinateText } from "./map/mapBounds";
import type { ShapeChange } from "./map/useEditHandles";
import { KIND_LABELS, PlaceList } from "./PlaceList";
import { placeTitle } from "./placeOrder";
import { PlacesMap } from "./PlacesMap";
import { TileHubCard } from "./TileHubCard";
import { overrideForTileHub, tileHubDraft, type TileHub } from "./tileHubs";
import { usePlaceHubs } from "./usePlaceHubs";

type Props = { placeHubs: PlaceHubsApi; request: ApiRequest; userId: string };

// The map is the page: every place drawn where it is, a list beside it, and
// the selected or new place's form in the side panel. A click on the map
// sets a new place's centre; dragging moves and sizes it. A click on a map
// hub's dot picks it for a rename or a hide, or opens the one it has.
export function PlacesPage({ placeHubs, request, userId }: Props) {
  const state = usePlaceHubs(placeHubs, request, userId);
  const [draft, setDraft] = useState<HubDraft | null>(null);
  const [tried, setTried] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [picked, setPicked] = useState<TileHub | null>(null);
  const hubs = state.list.data ?? [];
  const editingHub = draft?.id ? hubs.find((hub) => hub.id === draft.id) ?? null : null;

  const open = (next: HubDraft | null) => {
    if (state.pending) return;
    setDraft(next);
    setPicked(null);
    setTried(false);
    setDeleting(false);
  };
  const select = (id: string) => {
    const hub = hubs.find((row) => row.id === id);
    if (hub) open(draftOfHub(hub));
  };
  const pickHub = (hub: TileHub) => {
    if (state.pending) return;
    const existing = overrideForTileHub(hub, hubs);
    if (existing) {
      open(draftOfHub(existing));
      return;
    }
    open(null);
    setPicked(hub);
  };
  const hideHub = (hub: TileHub) =>
    void state.save(tileHubDraft(hub, "hidden")).then((saved) => saved && setPicked(null));
  const reshape = (change: ShapeChange) =>
    setDraft((current) =>
      current
        ? {
            ...current,
            latitude: coordinateText(change.latitude),
            longitude: coordinateText(change.longitude),
            ...(change.radiusMeters !== undefined ? { radiusMeters: String(clampHubRadius(change.radiusMeters)) } : {}),
          }
        : current,
    );
  const save = () => {
    if (!draft) return;
    setTried(true);
    if (hubDraftErrors(draft).length > 0) return;
    void state.save(draft).then((saved) => saved && open(null));
  };

  return (
    <>
      <PageHeader
        title={COPY.placesTitle}
        description={COPY.placesHint}
        actions={
          <>
            <Button small busy={state.list.isFetching} onClick={() => void state.list.refetch()}>{COPY.refresh}</Button>
            <Button small variant="primary" disabled={state.pending} onClick={() => open(emptyHubDraft())}>
              {COPY.placesAdd}
            </Button>
          </>
        }
      />
      {state.result ? <Notice tone={state.result.ok ? "success" : "error"}>{state.result.text}</Notice> : null}
      <div className="places-layout">
        <PlacesMap hubs={hubs} draft={draft} picked={picked} onSelect={select} onPickHub={pickHub} onShape={reshape} />
        <aside
          className="card places-side"
          aria-label={draft ? (draft.id ? COPY.placesEditing : COPY.placesNew) : picked ? COPY.placesTileHub : COPY.placesListLabel}
          onKeyDown={(event) => {
            if (event.key === "Escape" && (draft || picked) && !deleting) open(null);
          }}
        >
          {picked ? (
            <>
              <div className="places-side-head">
                <h2>{picked.name}</h2>
                <span className="muted small">{COPY.placesTileHub}</span>
              </div>
              <TileHubCard
                key={`${picked.name}|${picked.latitude}|${picked.longitude}`}
                hub={picked}
                pending={state.pending}
                onRename={() => open(tileHubDraft(picked, "rename"))}
                onHide={() => hideHub(picked)}
                onCancel={() => open(null)}
              />
            </>
          ) : draft ? (
            <>
              <div className="places-side-head">
                <h2>{draft.id ? (editingHub ? placeTitle(editingHub) : COPY.placesEditing) : draft.fromMap ? draft.sourceName : COPY.placesNew}</h2>
                <span className="muted small">{draft.id || draft.fromMap ? KIND_LABELS[draft.kind] : COPY.placesNew}</span>
              </div>
              {deleting && editingHub ? (
                <ConfirmStep
                  title={COPY.placesDeleteTitle}
                  body={COPY.placesDeleteBody}
                  details={[`${KIND_LABELS[editingHub.kind]}: ${placeTitle(editingHub)}`]}
                  confirmLabel={COPY.placesDelete}
                  danger
                  pending={state.pending}
                  onBack={() => setDeleting(false)}
                  onConfirm={() => void state.remove(editingHub.id).then((done) => done && open(null))}
                />
              ) : (
                <HubForm
                  key={draft.id ?? "new"}
                  draft={draft}
                  tried={tried}
                  pending={state.pending}
                  onChange={setDraft}
                  onSubmit={save}
                  onCancel={() => open(null)}
                  onDelete={editingHub ? () => setDeleting(true) : null}
                />
              )}
            </>
          ) : state.list.isPending ? (
            <LoadingList rows={5} height={48} />
          ) : state.list.isError ? (
            <ErrorState
              title={COPY.placesFailed}
              message={userErrorMessage(state.list.error, COPY.placesFailed)}
              retrying={state.list.isFetching}
              onRetry={() => void state.list.refetch()}
            />
          ) : hubs.length === 0 ? (
            <EmptyState title={COPY.placesEmpty}>{COPY.placesEmptyBody}</EmptyState>
          ) : (
            <PlaceList hubs={hubs} onSelect={select} />
          )}
        </aside>
      </div>
    </>
  );
}
