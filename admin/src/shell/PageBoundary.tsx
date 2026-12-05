import { Component, type ReactNode } from "react";

import { COPY } from "../copy";
import { ErrorState } from "../ui/States";

type State = { failed: boolean };

// A page's code comes in its own file. After a release the old file is gone,
// so a panel left open shows this instead of a blank screen.
export class PageBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <ErrorState title={COPY.pageLoadFailed} message={COPY.pageLoadFailedBody} onRetry={() => window.location.reload()} />;
  }
}
