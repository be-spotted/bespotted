import type { ReactNode } from "react";

import { COPY } from "../copy";
import { Button } from "./Button";

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="state">
      <p className="state-title">{title}</p>
      {children ? <div className="muted small">{children}</div> : null}
    </div>
  );
}

type ErrorProps = { title: string; message: string; onRetry?: () => void; retrying?: boolean };

export function ErrorState({ title, message, onRetry, retrying }: ErrorProps) {
  return (
    <div className="state state-error" role="alert">
      <p className="state-title">{title}</p>
      <p className="small pre">{message}</p>
      {onRetry ? (
        <Button small busy={retrying} onClick={onRetry}>{COPY.retry}</Button>
      ) : null}
    </div>
  );
}

export function Skeleton({ className, height }: { className?: string; height?: number }) {
  return <div className={className ? `skeleton ${className}` : "skeleton"} style={height ? { height } : undefined} aria-hidden="true" />;
}

export function LoadingList({ rows = 3, height = 160 }: { rows?: number; height?: number }) {
  return (
    <div className="list" role="status" aria-label={COPY.loading}>
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} height={height} />
      ))}
    </div>
  );
}

type NoticeTone = "info" | "success" | "error";

export function Notice({ tone = "info", children }: { tone?: NoticeTone; children: ReactNode }) {
  const className = tone === "info" ? "notice" : `notice notice-${tone}`;
  return (
    <div className={className} role={tone === "error" ? "alert" : "status"}>
      {tone === "info" ? <InfoIcon /> : null}
      <span>{children}</span>
    </div>
  );
}

function InfoIcon() {
  return (
    <svg className="notice-icon" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 7v4.2M8 4.6v.1" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
