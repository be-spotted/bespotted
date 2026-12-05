import type React from "react";

import type { AppLanguage, Spot, SpotWithMetrics } from "../../../app/types";
import type { COPY } from "../../../i18n/copy";

export type AppCopy = (typeof COPY)[AppLanguage];

export type RenderTopicPills = (
  spot: SpotWithMetrics,
  options?: { expanded?: boolean },
) => React.ReactNode;

export type SpotAction = (spot: Spot) => void | Promise<void>;
