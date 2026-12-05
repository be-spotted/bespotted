import { useSignIn } from "@clerk/clerk-react";
import { useState } from "react";

import { BASE_PATH, SSO_CALLBACK_PATH, absoluteUrl } from "../config";
import { COPY } from "../copy";
import { GateLayout } from "../shell/GateLayout";
import { Button } from "../ui/Button";
import { Notice } from "../ui/States";

export function SignInScreen() {
  const { signIn, isLoaded } = useSignIn();
  const [failed, setFailed] = useState(false);
  const start = () => {
    if (!signIn) return;
    setFailed(false);
    signIn
      .authenticateWithRedirect({
        strategy: "oauth_google",
        redirectUrl: absoluteUrl(SSO_CALLBACK_PATH),
        redirectUrlComplete: absoluteUrl(BASE_PATH),
      })
      .catch(() => setFailed(true));
  };
  return (
    <GateLayout>
      <h1>{COPY.signInTitle}</h1>
      <p className="muted">{COPY.signInBody}</p>
      <Button variant="primary" disabled={!isLoaded} onClick={start}>
        {COPY.signInGoogle}
      </Button>
      {failed ? <Notice tone="error">{COPY.signInFailed}</Notice> : null}
    </GateLayout>
  );
}
