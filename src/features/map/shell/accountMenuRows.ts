import type { AppLanguage } from "../../../app/types";
import { COPY } from "../../../i18n/copy";
import { SHELL_COPY } from "../../../i18n/shellCopy";
import { SIGN_IN_PROMPT_COPY } from "../../../i18n/signInPromptCopy";

export type AccountMenuKey = "sign-in" | "profile" | "notifications" | "messages" | "saved" | "feedback" | "settings" | "sign-out";

// `divided` draws a line above a row that starts a group.
export type AccountMenuRow = { key: AccountMenuKey; title: string; subtitle?: string; count: number; divided: boolean };

export type AccountMenuInput = {
  language: AppLanguage;
  guest: boolean;
  name: string;
  unreadNotifications: number;
  // Null while private messages are switched off.
  messages: { title: string; count: number } | null;
  feedback: boolean;
  // False until Clerk has loaded, as sign-out needs it.
  signOut: boolean;
};

const row = (key: AccountMenuKey, title: string, extra: Partial<AccountMenuRow> = {}): AccountMenuRow => ({
  key,
  title,
  count: 0,
  divided: false,
  ...extra,
});

// The phone's version of the web rail (webapp/src/features/shell/AccountMenu.tsx),
// in the same order and groups. A guest gets the sign-in prompt first, a
// member signs out from the last row. Opinia is last of the places, apart.
export function accountMenuRows(input: AccountMenuInput): AccountMenuRow[] {
  const t = COPY[input.language];
  const shell = SHELL_COPY[input.language];
  const feedback = input.feedback ? [row("feedback", shell.feedbackShort, { divided: true })] : [];
  if (input.guest) {
    const prompt = SIGN_IN_PROMPT_COPY[input.language];
    return [
      row("sign-in", prompt.title, { subtitle: prompt.plain }),
      row("settings", t.settings, { divided: true }),
      ...feedback,
    ];
  }
  return [
    row("profile", input.name, { subtitle: shell.yourProfile }),
    row("notifications", t.notifications, { count: input.unreadNotifications, divided: true }),
    ...(input.messages ? [row("messages", input.messages.title, { count: input.messages.count })] : []),
    row("saved", shell.saved),
    row("settings", t.settings),
    ...feedback,
    ...(input.signOut ? [row("sign-out", t.logout, { divided: true })] : []),
  ];
}

// The avatar button's badge adds unread notifications and messages.
export function accountButtonLabel(input: Pick<AccountMenuInput, "language" | "guest" | "unreadNotifications" | "messages">) {
  if (input.guest) return SIGN_IN_PROMPT_COPY[input.language].account;
  const account = SHELL_COPY[input.language].account;
  const count = input.unreadNotifications + (input.messages?.count ?? 0);
  if (count <= 0) return account;
  const t = COPY[input.language];
  const names = input.messages && input.messages.count > 0 ? `${t.notifications}, ${input.messages.title}` : t.notifications;
  return `${account} (${names} ${count})`;
}
