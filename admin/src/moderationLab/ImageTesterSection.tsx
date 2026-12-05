import { useEffect, useId, useState } from "react";

import type { ApiRequest } from "@shared/lib/api/request";

import { actionErrorText } from "../inbox/useItemActions";
import { ActionRow } from "../ui/ActionRow";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Notice } from "../ui/States";
import { Table } from "../ui/Table";
import { IMAGE_COPY, IMAGE_TYPES, checkImage, imageFileProblem, type ImageCheckResult, type ImageDecider } from "./imageCheck";
import type { LabStatus } from "./labTypes";

type Props = { request: ApiRequest; image: LabStatus["image"] };

// The picture and the answer live only in this component's state; the
// preview is a local object URL, revoked when the picture changes.
export function ImageTesterSection({ request, image }: Props) {
  const inputId = useId();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [result, setResult] = useState<ImageCheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const pick = (next: File | null) => {
    const problem = next ? imageFileProblem(next) : null;
    setResult(null);
    setError(problem);
    setFile(next && !problem ? next : null);
    if (!next || problem) setPreview(null);
  };
  const check = async () => {
    if (!file || checking) return;
    setChecking(true);
    setError(null);
    try {
      const answer = await checkImage(request, file, file.name);
      setUnsupported(answer === null);
      setResult(answer);
    } catch (failure) {
      setResult(null);
      const text = failure instanceof Error && failure.message === IMAGE_COPY.proxyTooBig ? failure.message : actionErrorText(failure);
      setError(text.trim() ? text : IMAGE_COPY.failed);
    } finally {
      setChecking(false);
    }
  };

  return (
    <section className="card" aria-label={IMAGE_COPY.title}>
      <div className="card-head">
        <h2>{IMAGE_COPY.title}</h2>
      </div>
      <p className="muted small">{IMAGE_COPY.hint}</p>
      <p className="muted small">
        {IMAGE_COPY.noWatchCases} {IMAGE_COPY.noVideo}
        {image.testerPerMinute ? ` ${IMAGE_COPY.perMinute(image.testerPerMinute)}` : ""}
      </p>
      {!image.enabled ? (
        <Notice>{IMAGE_COPY.filterOff}</Notice>
      ) : unsupported ? (
        <Notice>{IMAGE_COPY.unsupported}</Notice>
      ) : (
        <div className="lab-tester-grid">
          <div className="lab-form">
            <div className="field">
              <label className="field-label" htmlFor={inputId}>{IMAGE_COPY.pick}</label>
              <input
                id={inputId}
                className="input lab-file"
                type="file"
                accept={IMAGE_TYPES.join(",")}
                onChange={(event) => pick(event.target.files?.[0] ?? null)}
              />
            </div>
            {preview ? <img className="lab-preview" src={preview} alt="" /> : null}
            <ActionRow>
              <Button variant="primary" busy={checking} disabled={!file} onClick={() => void check()}>{IMAGE_COPY.check}</Button>
            </ActionRow>
          </div>
          <div className="lab-tester-out">
            {error ? <Notice tone="error">{error}</Notice> : null}
            {result ? <ImageResult result={result} /> : null}
          </div>
        </div>
      )}
    </section>
  );
}

function deciderText(decider: ImageDecider | null) {
  if (!decider) return IMAGE_COPY.nothingDecided;
  return decider.kind === "provider_flag"
    ? IMAGE_COPY.providerFlag(decider.categories)
    : IMAGE_COPY.scoreLimit(decider.category, decider.score, decider.limit);
}

function ImageResult({ result }: { result: ImageCheckResult }) {
  const answer = result.authorAnswer;
  return (
    <div className="lab-result" aria-live="polite">
      <div className="lab-verdict">
        <Badge tone={result.decision === "published" ? "accent" : result.decision === "blocked" ? "danger" : "neutral"}>
          {IMAGE_COPY.decisions[result.decision]}
        </Badge>
        <span className="muted small">{deciderText(result.decidedBy)}</span>
      </div>
      <dl className="lab-answer">
        <dt>Autor zobaczy</dt>
        <dd>{answer ? `${answer.status}: ${answer.body.error ?? ""}` : "nic, zdjęcie się publikuje"}</dd>
        <dt>Filtr</dt>
        <dd>{result.model}{result.providerOutcome ? `, ${result.providerOutcome}` : ""}</dd>
        {result.image ? (
          <>
            <dt>Zdjęcie</dt>
            <dd>{IMAGE_COPY.afterEncode(result.image.width, result.image.height, Math.round(result.image.bytes / 1024))}</dd>
          </>
        ) : null}
        <dt>Czas</dt>
        <dd>{IMAGE_COPY.timings(result.millis.decode, result.millis.filter)}</dd>
      </dl>
      {result.categories.length > 0 ? (
        <>
          <Table label={IMAGE_COPY.category}>
            <thead>
              <tr>
                <th scope="col">{IMAGE_COPY.category}</th>
                <th scope="col" className="n">{IMAGE_COPY.score}</th>
                <th scope="col" className="n">{IMAGE_COPY.limit}</th>
                <th scope="col">{IMAGE_COPY.flag}</th>
              </tr>
            </thead>
            <tbody>
              {result.categories.map((category) => (
                <tr key={category.name}>
                  <th scope="row">
                    {category.name}
                    {category.appliesToImage ? <span className="muted small"> · {IMAGE_COPY.forImage}</span> : null}
                  </th>
                  <td className={category.overLimit ? "n lab-score-over" : "n"}>{category.score.toFixed(3)}</td>
                  <td className={category.limit === null ? "n zero" : "n"}>{category.limit ?? "-"}</td>
                  <td>{category.providerFlag ? <Badge tone="danger">tak</Badge> : <span className="muted">nie</span>}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="muted small">{IMAGE_COPY.imageOnly}</p>
        </>
      ) : null}
    </div>
  );
}
