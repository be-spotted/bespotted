import { useState, type FormEvent } from "react";

import { userErrorMessage } from "@shared/lib/api/ApiRequestError";
import { spotWebLinkFor } from "@shared/lib/deepLinks";

import type { AdminClient } from "../auth/useAdminClient";
import { COPY } from "../copy";
import { Button } from "../ui/Button";
import { TextField } from "../ui/Field";
import { PageHeader } from "../ui/PageHeader";
import { SegmentedControl } from "../ui/SegmentedControl";
import { EmptyState, ErrorState, LoadingList, Notice } from "../ui/States";
import { DEFAULT_BROWSE_FILTERS, type BrowseFilters } from "./browse/browseModel";
import { SpotBrowser } from "./browse/SpotBrowser";
import { TargetCard } from "./TargetCard";
import { adminReplyFacts, adminSpotFacts, hiddenFacts, replyFacts, spotFacts } from "./targetFacts";
import { parseTargetInput, type ParsedTarget, type TargetType } from "./targetInput";
import { useDirectActions, type DirectTarget } from "./useDirectActions";
import { useDirectTarget, type LoadedTarget } from "./useDirectTarget";

type Props = { canBanAccounts: boolean; client: AdminClient; userId: string };

const TYPES: TargetType[] = ["spot", "reply"];
const keyOf = (target: DirectTarget) => `${target.targetType}:${target.targetId}`;

type CardsProps = {
  actions: ReturnType<typeof useDirectActions>;
  canBanAccounts: boolean;
  loaded: LoadedTarget;
  openKey: string | null;
  target: ParsedTarget;
  onToggle: (key: string) => void;
};

function TargetCards({ actions, canBanAccounts, loaded, openKey, target, onToggle }: CardsProps) {
  const card = (cardTarget: DirectTarget, hidden: boolean | null) => ({
    actions,
    canBanAccounts,
    hidden,
    open: openKey === keyOf(cardTarget),
    target: cardTarget,
    onToggle: () => onToggle(keyOf(cardTarget)),
  });
  if (loaded.source === "gone") return <EmptyState title={COPY.actionsGone} />;
  if (loaded.source === "admin-reply") {
    const { reply } = loaded;
    return (
      <>
        <TargetCard
          {...card({ targetType: "reply", targetId: reply.id }, !!reply.hidden)}
          content={reply.content}
          facts={adminReplyFacts(reply, COPY)}
          link={null}
          mediaUrl={null}
        />
        <h2>{COPY.actionsReplyPost}</h2>
        <TargetCard
          {...card({ targetType: "spot", targetId: reply.spot.id }, !!reply.spot.hidden)}
          content={reply.spot.content}
          facts={adminSpotFacts(reply.spot, COPY)}
          link={spotWebLinkFor(reply.spot.id)}
          mediaUrl={reply.spot.mediaUrl}
        />
      </>
    );
  }
  if (loaded.source === "hidden") {
    const { item } = loaded;
    return (
      <TargetCard
        {...card({ targetType: item.targetType, targetId: item.targetId }, true)}
        content={item.content}
        facts={hiddenFacts(item, COPY)}
        link={item.targetType === "spot" ? spotWebLinkFor(item.targetId) : null}
        mediaUrl={item.mediaUrl}
      />
    );
  }
  if (loaded.source === "none") {
    return (
      <>
        <Notice>
          {target.targetType === "reply" ? `${COPY.actionsReplyNoFetch} ` : ""}
          {COPY.actionsNotFound}
        </Notice>
        <TargetCard
          {...card(target, null)}
          content=""
          facts={[{ label: COPY.factTargetId, value: target.targetId }]}
          link={null}
          mediaUrl={null}
        />
      </>
    );
  }
  const { replies, repliesCapped } = loaded;
  const spotCard =
    loaded.source === "admin-spot" ? (
      <TargetCard
        {...card({ targetType: "spot", targetId: loaded.spot.id }, !!loaded.spot.hidden)}
        content={loaded.spot.content}
        facts={adminSpotFacts(loaded.spot, COPY)}
        link={spotWebLinkFor(loaded.spot.id)}
        mediaUrl={loaded.spot.mediaUrl}
      />
    ) : (
      <TargetCard
        {...card({ targetType: "spot", targetId: loaded.spot.id }, false)}
        content={loaded.spot.caption}
        facts={spotFacts(loaded.spot, COPY)}
        link={spotWebLinkFor(loaded.spot.id)}
        mediaUrl={loaded.spot.mediaUrl ?? loaded.spot.imageUrl}
      />
    );
  return (
    <>
      {spotCard}
      <h2>{COPY.actionsReplies}</h2>
      {replies.length === 0 ? <EmptyState title={COPY.actionsRepliesNone} /> : null}
      {replies.map((reply) => (
        <TargetCard
          key={reply.id}
          {...card({ targetType: "reply", targetId: reply.id }, false)}
          content={reply.body}
          facts={replyFacts(reply, COPY)}
          link={null}
          mediaUrl={null}
        />
      ))}
      {repliesCapped ? <Notice>{COPY.actionsRepliesCapped}</Notice> : null}
    </>
  );
}

// Browse posts newest first or by activity and act on a card, or paste a
// post link or id to open one directly.
export function DirectActionsPage({ canBanAccounts, client, userId }: Props) {
  const [input, setInput] = useState("");
  const [bareType, setBareType] = useState<TargetType>("spot");
  const [target, setTarget] = useState<ParsedTarget | null>(null);
  const [badInput, setBadInput] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [filters, setFilters] = useState<BrowseFilters>(DEFAULT_BROWSE_FILTERS);
  const loaded = useDirectTarget(client, userId, target);
  const actions = useDirectActions(client.admin, userId);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = parseTargetInput(input, bareType);
    setBadInput(parsed === null);
    setTarget(parsed);
    setOpenKey(null);
    if (parsed && target && keyOf(parsed) === keyOf(target)) void loaded.refetch();
  };
  const clear = () => {
    setTarget(null);
    setInput("");
    setBadInput(false);
  };

  return (
    <>
      <PageHeader title={COPY.actionsTitle} description={COPY.actionsSubtitle} />
      <form className="card search-card" role="search" onSubmit={submit}>
        <TextField
          label={COPY.actionsInput}
          value={input}
          maxLength={300}
          placeholder={COPY.actionsPlaceholder}
          hint={COPY.actionsHint}
          error={badInput ? COPY.actionsBadInput : null}
          onChange={(value) => {
            setInput(value);
            setBadInput(false);
          }}
        />
        <div className="action-row">
          <SegmentedControl
            label={COPY.actionsBareIdType}
            options={TYPES.map((type) => ({ value: type, label: type === "spot" ? COPY.actionsTypeSpot : COPY.actionsTypeReply }))}
            value={bareType}
            onChange={setBareType}
          />
          <Button type="submit" variant="primary" busy={target !== null && loaded.isFetching} disabled={!input.trim()}>
            {COPY.actionsLoad}
          </Button>
          {target || input ? <Button variant="quiet" onClick={clear}>{COPY.actionsClear}</Button> : null}
        </div>
      </form>
      {actions.result?.ok ? <Notice tone="success">{actions.result.text}</Notice> : null}
      {target ? (
        <section className="stack" aria-label={COPY.actionsResult}>
          {loaded.isPending ? (
            <LoadingList rows={1} />
          ) : loaded.isError ? (
            <ErrorState title={COPY.actionsLoadFailed} message={userErrorMessage(loaded.error, COPY.actionsLoadFailed)} />
          ) : (
            <TargetCards
              actions={actions}
              canBanAccounts={canBanAccounts}
              loaded={loaded.data}
              openKey={openKey}
              target={target}
              onToggle={(key) => setOpenKey(openKey === key ? null : key)}
            />
          )}
        </section>
      ) : (
        <SpotBrowser
          actions={actions}
          canBanAccounts={canBanAccounts}
          client={client}
          filter={input}
          filters={filters}
          userId={userId}
          onFilters={setFilters}
        />
      )}
    </>
  );
}
