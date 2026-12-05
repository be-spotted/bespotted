import { useAuth, useClerk } from "@clerk/clerk-react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { BootFrame } from "../shell/PanelFrame";
import { AccessGate } from "./AccessGate";
import { SignInScreen } from "./SignInScreen";

export function SessionGate() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const { signOut } = useClerk();
  const queryClient = useQueryClient();

  // Operator data lives only in memory and only for the account that loaded it.
  const shownUser = useRef(userId);
  useEffect(() => {
    if (shownUser.current === userId) return;
    const previous = shownUser.current;
    shownUser.current = userId;
    // Clearing while Clerk first reports the account would cancel the status
    // query already in flight and leave the gate loading forever.
    if (previous) queryClient.clear();
  }, [queryClient, userId]);

  if (!isLoaded) return <BootFrame />;
  if (!isSignedIn || !userId) return <SignInScreen />;
  const leave = () => {
    queryClient.clear();
    void signOut();
  };
  return <AccessGate key={userId} userId={userId} onSignOut={leave} />;
}
