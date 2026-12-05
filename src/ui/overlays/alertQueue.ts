// webapp/src/ui/AlertHost.tsx: the same call shape as React Native's
// Alert.alert, so confirmations open the one Dialog instead of the system
// alert. Requests wait in a queue and show one at a time.
export type AlertButton = {
  text: string;
  style?: "cancel" | "destructive" | "default";
  onPress?: () => void | Promise<void>;
};

export type AlertRequest = {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
};

export type AlertLayout = {
  primary: AlertButton | null;
  cancel: AlertButton | null;
  // More than one choice (a report reason) is a list of rows in the body.
  listed: AlertButton[];
};

export function alertLayout(buttons: readonly AlertButton[]): AlertLayout {
  const choices = buttons.filter((button) => button.style !== "cancel");
  const cancel = buttons.find((button) => button.style === "cancel") ?? null;
  const listed = choices.length > 1;
  return { primary: listed ? null : (choices[0] ?? null), cancel, listed: listed ? choices : [] };
}

let pushAlert: ((request: AlertRequest) => void) | null = null;
let nextId = 1;
const waiting: AlertRequest[] = [];

// An alert without buttons gets the host's OK, so it can still be closed.
export const Alert = {
  alert(title: string, message?: string, buttons?: AlertButton[]) {
    const request = { id: nextId++, title, message, buttons: buttons?.length ? buttons : [] };
    if (pushAlert) pushAlert(request);
    else waiting.push(request);
  },
};

// The mounted host takes the queue; alerts raised before it mounted wait.
export function attachAlertHost(push: (request: AlertRequest) => void) {
  pushAlert = push;
  for (const request of waiting.splice(0)) push(request);
  return () => {
    if (pushAlert === push) pushAlert = null;
  };
}
