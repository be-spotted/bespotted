export type FullScreenPanels = {
  authPromptOpen: boolean;
  composer: boolean;
  legalGateOpen: boolean;
  legalOpen: boolean;
  notificationsOpen: boolean;
  onboardingOpen: boolean;
  profileOpen: boolean;
  replying: boolean;
  selected: boolean;
  settingsOpen: boolean;
};

export const isFullScreenOpen = (panels: FullScreenPanels) =>
  panels.composer ||
  panels.selected ||
  panels.replying ||
  panels.settingsOpen ||
  panels.profileOpen ||
  panels.notificationsOpen ||
  panels.legalOpen ||
  panels.legalGateOpen ||
  panels.authPromptOpen ||
  panels.onboardingOpen;
