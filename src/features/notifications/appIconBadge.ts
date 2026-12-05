// The app icon badge follows the same count as the avatar badge and the web
// tab: unread notifications plus unread messages, none for a guest.
export const appIconBadgeCount = ({
  signedIn,
  unreadNotifications,
  unreadMessages,
}: {
  signedIn: boolean;
  unreadNotifications: number;
  unreadMessages: number;
}) => (signedIn ? Math.max(0, unreadNotifications) + Math.max(0, unreadMessages) : 0);
