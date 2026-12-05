// The account button and its menu are the plain way in, with no action to
// explain, like the web's "sign in" entry.
const ENTRY_REASONS: ReadonlySet<string> = new Set(["account_menu", "top_bar", "own_profile", "sign_in"]);

export const signInPromptReason = (reason: string | null | undefined): string | null =>
  reason && !ENTRY_REASONS.has(reason) ? reason : null;
