import { Badge } from "../ui/Badge";
import { LAB_COPY } from "./labCopy";
import type { LabStatus } from "./labTypes";

const RUNBOOK_URL = "https://github.com/be-spotted/bespotted_codex/blob/main/docs/MEDIA_MODERATION.md";

// What runs on the server now, in order, and the image filter, read-only.
export function PipelineStrip({ status }: { status: LabStatus }) {
  const { guard, judge, image } = status;
  const judgeState = !judge.configured ? LAB_COPY.notConfigured : judge.paused ? LAB_COPY.paused : LAB_COPY.on;
  return (
    <section className="card lab-strip" aria-label={LAB_COPY.pipeline}>
      <dl className="facts lab-facts">
        <div>
          <dt>1. {LAB_COPY.rules}</dt>
          <dd>{LAB_COPY.on}</dd>
        </div>
        <div>
          <dt>2. {LAB_COPY.guard}</dt>
          <dd>
            {guard.configured ? `${guard.model}, ${LAB_COPY.threshold} ${guard.threshold}` : LAB_COPY.notConfigured}
          </dd>
        </div>
        <div>
          <dt>3. {LAB_COPY.judge}</dt>
          <dd>
            {judgeState}
            {judge.configured && judge.timeoutMs !== null ? `, ${LAB_COPY.millis(judge.timeoutMs)}` : null}
            {judge.notesInPrompt ? <> <Badge tone="outline">{LAB_COPY.notesInPrompt}</Badge></> : null}
          </dd>
        </div>
        <div>
          <dt>{LAB_COPY.images}</dt>
          <dd>
            {image.enabled && image.filter ? LAB_COPY.imageOn(image.filter) : LAB_COPY.imageOff}.{" "}
            <a href={RUNBOOK_URL} target="_blank" rel="noreferrer">{LAB_COPY.imageRunbook}</a>
          </dd>
        </div>
      </dl>
    </section>
  );
}
