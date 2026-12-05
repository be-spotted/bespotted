import { useState } from "react";

import { COPY } from "../copy";
import { ConfirmStep } from "../decision/ConfirmStep";
import { ActionRow } from "../ui/ActionRow";
import { Button } from "../ui/Button";
import type { TileHub } from "./tileHubs";

type Props = {
  hub: TileHub;
  pending: boolean;
  onRename: () => void;
  onHide: () => void;
  onCancel: () => void;
};

// A map hub picked on the map that has no rename or hide yet.
export function TileHubCard({ hub, pending, onRename, onHide, onCancel }: Props) {
  const [hiding, setHiding] = useState(false);
  const point = `${hub.latitude.toFixed(5)}, ${hub.longitude.toFixed(5)}`;
  if (hiding) {
    return (
      <ConfirmStep
        title={COPY.placesHideTitle}
        body={COPY.placesHideBody}
        details={[hub.name, point]}
        confirmLabel={COPY.placesHideHub}
        danger
        pending={pending}
        onBack={() => setHiding(false)}
        onConfirm={onHide}
      />
    );
  }
  return (
    <div className="form">
      <p className="muted small">{COPY.placesTileHubBody}</p>
      <div className="field">
        <span className="field-label">{COPY.placesSourceName}</span>
        <span>{hub.name}</span>
        <span className="field-help num">{point}</span>
      </div>
      <ActionRow danger={<Button variant="danger" disabled={pending} onClick={() => setHiding(true)}>{COPY.placesHideHub}</Button>}>
        <Button variant="primary" disabled={pending} onClick={onRename}>{COPY.placesRenameHub}</Button>
        <Button variant="quiet" disabled={pending} onClick={onCancel}>{COPY.placesCancel}</Button>
      </ActionRow>
    </div>
  );
}
