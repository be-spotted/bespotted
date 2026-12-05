import { composerChipMenu as chipMenuModel, type ChipMenuInput } from "@shared/features/spots/composerChipMenus";

import type { MenuItem } from "../../ui/Menu";

export type ChipMenu = { label: string; items: MenuItem[] };

// The shared rows of a chip's menu as the web Menu's single-choice items.
export function composerChipMenu(input: ChipMenuInput): ChipMenu | null {
  const menu = chipMenuModel(input);
  if (!menu) return null;
  return {
    label: menu.label,
    items: menu.rows.map(({ key, label, checked, divided, pick }) => ({ key, label, checked, divided, run: pick })),
  };
}
