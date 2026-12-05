import { brandColors } from "../../../ui/theme/brandColors";
import type { UiTheme } from "../../../ui/theme/UiTheme";

export type MapPinLook = { fill: string; icon: string; ring: string };

// webapp theme.tsx: --primary-container, --on-primary-container and --surface.
export const mapPinLook = ({ name, colors }: Pick<UiTheme, "name" | "colors">): MapPinLook =>
  name === "light"
    ? { fill: brandColors.lavenderMist, icon: brandColors.deepNavy, ring: colors.canvas }
    : { fill: brandColors.purple, icon: brandColors.lavenderMist, ring: name === "oled" ? colors.canvas : brandColors.deepNavy };
