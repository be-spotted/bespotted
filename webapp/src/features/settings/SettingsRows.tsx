import { mdiChevronRight } from "@mdi/js";
import { useState } from "react";

import type { AppLanguage } from "@shared/app/types";
import { OFFICIAL_POSTS_COPY } from "@shared/features/map/settings/officialPostsCopy";
import { SETTINGS_COPY } from "@shared/i18n/settingsCopy";

import { Switch } from "../../ui/controls";
import { MdiIcon } from "../../ui/MdiIcon";
import type { MapCtx } from "../map/controller/useTrustPanelsWeb";

export function SettingsGroup({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="settings-group">
      {title ? <h3 className="settings-group-title">{title}</h3> : null}
      <div className="settings-card">{children}</div>
    </section>
  );
}

export function SettingsRow({
  title,
  description,
  control,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  control?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="settings-row">
      <div className="settings-row-main">
        <span className="settings-row-text">
          <span className="settings-row-title">{title}</span>
          {description ? <span className="settings-row-description">{description}</span> : null}
        </span>
        {control ? <div className="settings-row-control">{control}</div> : null}
      </div>
      {children}
    </div>
  );
}

// A long helper text: two lines, "More" shows the rest in place. Nothing is
// dropped, since consent texts must stay complete.
export function SettingsDetail({ language, text }: { language: AppLanguage; text: string }) {
  const [open, setOpen] = useState(false);
  const copy = SETTINGS_COPY[language];
  return (
    <p className={`settings-row-description settings-row-detail${open ? "" : " clamped"}`}>
      <span className="settings-row-detail-text">{text}</span>
      <button type="button" className="settings-more" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {open ? copy.less : copy.more}
      </button>
    </p>
  );
}

export function SettingsLinkRow({
  title,
  description,
  danger = false,
  chevron = true,
  disabled,
  onClick,
}: {
  title: string;
  description?: string;
  danger?: boolean;
  chevron?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`settings-row settings-row-button${danger ? " danger" : ""}`}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="settings-row-main">
        <span className="settings-row-text">
          <span className="settings-row-title">{title}</span>
          {description ? <span className="settings-row-description">{description}</span> : null}
        </span>
        {chevron ? <MdiIcon path={mdiChevronRight} size={20} /> : null}
      </span>
    </button>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ id: T; label: string }>;
  onChange: (id: T) => void;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="radio"
          aria-checked={value === option.id}
          className={`segment one-line${value === option.id ? " active" : ""}`}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function SettingsFeedContent({ ctx }: { ctx: MapCtx }) {
  const copy = OFFICIAL_POSTS_COPY[ctx.language];
  return (
    <SettingsGroup title={copy.sectionTitle}>
      <SettingsRow
        title={copy.title}
        control={
          <Switch
            checked={ctx.preferences.hideOfficialPosts}
            label={copy.title}
            onChange={(hide) => void ctx.updateHideOfficialPosts(hide)}
          />
        }
      />
    </SettingsGroup>
  );
}
