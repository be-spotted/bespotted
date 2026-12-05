// "9+" above nine, nothing at zero (docs/UI_GUIDELINES.md "Chips, tabs and badges").
export const badgeText = (count: number) => (count > 9 ? "9+" : String(count));

export const showsBadge = (count: number) => Number.isFinite(count) && count > 0;

// An avatar's initial: the first character of the name, never half of an
// emoji or a combined letter.
export const initialOf = (name: string) => Array.from(name.trim())[0]?.toLocaleUpperCase() ?? "";
