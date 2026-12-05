import type { AppLanguage } from "../app/types";
import { countLabel } from "./plural";

const THANKS_PL = { one: "podziękowanie", few: "podziękowania", many: "podziękowań" };

/** "12 podziękowań", "3 podziękowania", "1 podziękowanie"; "12 thanks". */
export const thanksCountLabel = (count: number, language: AppLanguage): string =>
  language === "en" ? `${count} thanks` : countLabel(count, THANKS_PL);
