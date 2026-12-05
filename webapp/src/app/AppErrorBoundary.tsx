import React from "react";

import { failBootSplash } from "../ui/bootSplash";

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { failed: boolean }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    failBootSplash();
  }
  render() {
    if (this.state.failed) return <div className="fatal-error" />;
    return this.props.children;
  }
}
