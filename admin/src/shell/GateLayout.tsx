import type { ReactNode } from "react";

import { Brand } from "./TopBar";

// Sign-in, the access check and "no access" share one centred card.
export function GateLayout({ children }: { children: ReactNode }) {
  return (
    <main className="gate">
      <div className="gate-card">
        <Brand />
        {children}
      </div>
    </main>
  );
}
