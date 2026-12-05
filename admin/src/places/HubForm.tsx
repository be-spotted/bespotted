import { HUB_RADIUS_MAX_METERS, HUB_RADIUS_MIN_METERS } from "@shared/features/map/hubCircle";

import { COPY } from "../copy";
import { ActionRow } from "../ui/ActionRow";
import { Button } from "../ui/Button";
import { TextField } from "../ui/Field";
import { SegmentedControl } from "../ui/SegmentedControl";
import {
  HUB_KINDS,
  HUB_NAME_MAX,
  HUB_SOURCE_NAME_MAX,
  emptyHubDraft,
  hubDraftErrors,
  type HubDraft,
  type HubDraftError,
} from "./hubRules";
import { KIND_LABELS } from "./PlaceList";

const ERROR_TEXT: Record<HubDraftError, string> = {
  name: COPY.placesErrorName,
  sourceName: COPY.placesErrorSourceName,
  latitude: COPY.placesErrorLatitude,
  longitude: COPY.placesErrorLongitude,
  radius: COPY.placesErrorRadius,
};

type Props = {
  draft: HubDraft;
  tried: boolean;
  pending: boolean;
  onChange: (draft: HubDraft) => void;
  onSubmit: () => void;
  onCancel: () => void;
  onDelete: (() => void) | null;
};

// The kind and the source name are fixed once the override exists; the
// backend only lets an edit change the name, the point and the radius. The
// map edits the same draft, so the numbers here follow a drag.
export function HubForm({ draft, tried, pending, onChange, onSubmit, onCancel, onDelete }: Props) {
  const editing = draft.id !== null;
  const sourceFixed = editing || draft.fromMap === true;
  const errors = new Set(hubDraftErrors(draft));
  const errorFor = (field: HubDraftError) => (tried && errors.has(field) ? ERROR_TEXT[field] : null);
  const set = (field: keyof HubDraft) => (value: string) => onChange({ ...draft, [field]: value });
  const radius = Number(draft.radiusMeters);

  return (
    <form
      className="form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      {sourceFixed ? null : (
        <SegmentedControl
          label={COPY.placesKind}
          options={HUB_KINDS.map((kind) => ({ value: kind, label: KIND_LABELS[kind] }))}
          value={draft.kind}
          onChange={(kind) => onChange({ ...emptyHubDraft(kind), latitude: draft.latitude, longitude: draft.longitude })}
        />
      )}
      <p className="muted small">{draft.kind === "custom" ? COPY.placesMapHintCustom : COPY.placesMapHintPoint}</p>
      {draft.kind !== "custom" ? (
        sourceFixed ? (
          <div className="field">
            <span className="field-label">{COPY.placesSourceName}</span>
            <span>{draft.sourceName}</span>
            <span className="field-help">{editing ? COPY.placesSourceFixed : COPY.placesSourceFromMap}</span>
          </div>
        ) : (
          <TextField
            label={COPY.placesSourceName}
            value={draft.sourceName}
            maxLength={HUB_SOURCE_NAME_MAX}
            hint={COPY.placesSourceHint}
            error={errorFor("sourceName")}
            onChange={set("sourceName")}
          />
        )
      ) : null}
      {draft.kind !== "hidden" ? (
        <TextField label={COPY.placesName} value={draft.name} maxLength={HUB_NAME_MAX} error={errorFor("name")} onChange={set("name")} />
      ) : null}
      {draft.kind === "custom" ? (
        <div className="field">
          <TextField
            label={COPY.placesRadius}
            value={draft.radiusMeters}
            inputMode="numeric"
            error={errorFor("radius")}
            hint={`${HUB_RADIUS_MIN_METERS} - ${HUB_RADIUS_MAX_METERS} m`}
            onChange={set("radiusMeters")}
          />
          <input
            type="range"
            className="range"
            min={HUB_RADIUS_MIN_METERS}
            max={HUB_RADIUS_MAX_METERS}
            step={10}
            value={Number.isFinite(radius) ? radius : HUB_RADIUS_MIN_METERS}
            aria-label={COPY.placesRadius}
            onChange={(event) => onChange({ ...draft, radiusMeters: event.target.value })}
          />
        </div>
      ) : null}
      <div className="form-grid">
        <TextField label={COPY.placesLatitude} value={draft.latitude} inputMode="decimal" error={errorFor("latitude")} onChange={set("latitude")} />
        <TextField label={COPY.placesLongitude} value={draft.longitude} inputMode="decimal" error={errorFor("longitude")} onChange={set("longitude")} />
      </div>
      <ActionRow
        danger={
          onDelete ? (
            <Button variant="danger" disabled={pending} onClick={onDelete}>{COPY.placesDelete}</Button>
          ) : undefined
        }
      >
        <Button type="submit" variant="primary" busy={pending}>{COPY.placesSave}</Button>
        <Button variant="quiet" disabled={pending} onClick={onCancel}>{COPY.placesCancel}</Button>
      </ActionRow>
    </form>
  );
}
