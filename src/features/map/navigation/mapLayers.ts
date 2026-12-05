import type { OpenLayers } from "./layerStack";

// What is open on the map screen, as plain flags.
export type MapLayerFlags = {
  authPromptOpen: boolean;
  chatOpen: boolean;
  composer: boolean;
  // A city opened from the country level; Back flies back to the country.
  countryReturn: boolean;
  editingSpot: boolean;
  feedbackOpen: boolean;
  groupOpen: boolean;
  legalGateOpen: boolean;
  legalOpen: boolean;
  listOpen: boolean;
  messagesOpen: boolean;
  notificationsOpen: boolean;
  placing: boolean;
  postOpen: boolean;
  profileEditorOpen: boolean;
  profileOpen: boolean;
  repliesOpen: boolean;
  reportOpen: boolean;
  savedSpotsOpen: boolean;
  searchExpanded: boolean;
  settingsOpen: boolean;
  settingsPageOpen: boolean;
  topicOpen: boolean;
};

// A new post's form sits on the pin it was placed with: Back from the form
// returns to moving the pin, and Back again drops the draft. An edit has no
// pin step under it.
export const mapOpenLayers = (f: MapLayerFlags): OpenLayers => ({
  country: f.countryReturn,
  list: f.listOpen,
  topic: f.topicOpen,
  group: f.groupOpen,
  search: f.searchExpanded,
  placing: f.placing || (f.composer && !f.editingSpot),
  composer: f.composer,
  replies: f.repliesOpen,
  post: f.postOpen,
  profile: f.profileOpen,
  settings: f.settingsOpen,
  settingsPage: f.settingsOpen && f.settingsPageOpen,
  messages: f.messagesOpen,
  chat: f.messagesOpen && f.chatOpen,
  notifications: f.notificationsOpen,
  saved: f.savedSpotsOpen,
  editor: f.profileEditorOpen,
  legal: f.legalOpen,
  legalGate: f.legalGateOpen,
  authPrompt: f.authPromptOpen,
  feedback: f.feedbackOpen,
  report: f.reportOpen,
});
