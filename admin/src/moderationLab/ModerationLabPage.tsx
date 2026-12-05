import { userErrorMessage } from "@shared/lib/api/ApiRequestError";
import type { ApiRequest } from "@shared/lib/api/request";

import { COPY } from "../copy";
import { Button } from "../ui/Button";
import { PageHeader } from "../ui/PageHeader";
import { ErrorState, LoadingList, Notice } from "../ui/States";
import { EvalSection } from "./EvalSection";
import { ImageTesterSection } from "./ImageTesterSection";
import "./lab.css";
import { LAB_COPY } from "./labCopy";
import { NotesSection } from "./NotesSection";
import { PipelineStrip } from "./PipelineStrip";
import { TesterSection } from "./TesterSection";
import { useLabAction, useLabApi, useLabStatus } from "./useLab";
import { WatchCasesSection } from "./WatchCasesSection";

type Props = { request: ApiRequest; userId: string };

export function ModerationLabPage({ request, userId }: Props) {
  const api = useLabApi(request);
  const status = useLabStatus(api, userId);
  const action = useLabAction(userId);
  const data = status.data;

  return (
    <>
      <PageHeader
        title={LAB_COPY.title}
        description={LAB_COPY.hint}
        actions={<Button small busy={status.isFetching} onClick={() => void status.refetch()}>{COPY.refresh}</Button>}
      />
      {action.result ? <Notice tone={action.result.ok ? "success" : "error"}>{action.result.text}</Notice> : null}
      {status.isPending ? (
        <LoadingList rows={3} height={120} />
      ) : status.isError ? (
        <ErrorState
          title={LAB_COPY.statusFailed}
          message={userErrorMessage(status.error, LAB_COPY.statusFailed)}
          retrying={status.isFetching}
          onRetry={() => void status.refetch()}
        />
      ) : !data ? (
        <Notice>{LAB_COPY.unsupported}</Notice>
      ) : (
        <div className="lab-page">
          <PipelineStrip status={data} />
          <TesterSection api={api} hasDraft={data.notes.draft !== null} action={action} />
          <ImageTesterSection request={request} image={data.image} />
          <EvalSection api={api} userId={userId} status={data} action={action} />
          <div className="lab-columns">
            <NotesSection api={api} userId={userId} status={data} action={action} />
            <WatchCasesSection api={api} userId={userId} status={data} action={action} />
          </div>
        </div>
      )}
    </>
  );
}
