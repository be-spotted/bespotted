import { useEffect } from "react";

const ICON_SOURCE = "/icon-192.png";
const ICON_SIZE = 64;
const DOT_COLOR = "#E5484D";

type BadgeNavigator = Navigator & {
  setAppBadge?: (count?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

const iconLink = () => document.querySelector<HTMLLinkElement>('link[rel="icon"]');

let dottedIcon: Promise<string | null> | null = null;

const drawDottedIcon = () =>
  new Promise<string | null>((resolve) => {
    const image = new Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = ICON_SIZE;
      canvas.height = ICON_SIZE;
      const context = canvas.getContext("2d");
      if (!context) return resolve(null);
      context.drawImage(image, 0, 0, ICON_SIZE, ICON_SIZE);
      const radius = ICON_SIZE * 0.2;
      context.beginPath();
      context.arc(ICON_SIZE - radius - 1, radius + 1, radius, 0, Math.PI * 2);
      context.fillStyle = DOT_COLOR;
      context.fill();
      context.lineWidth = 3;
      context.strokeStyle = "#FFFFFF";
      context.stroke();
      resolve(canvas.toDataURL("image/png"));
    };
    image.onerror = () => resolve(null);
    image.src = ICON_SOURCE;
  });

// Unread notifications show as a red dot on the tab icon, a count in the tab
// title and, for the installed app, a badge on its icon.
export function useUnreadBadge(count: number) {
  const unread = count > 0;

  useEffect(() => {
    const link = iconLink();
    if (!link) return;
    const original = { href: link.href, type: link.type };
    if (!unread) return;
    let cancelled = false;
    dottedIcon ??= drawDottedIcon();
    void dottedIcon.then((href) => {
      if (cancelled || !href) return;
      link.type = "image/png";
      link.href = href;
    });
    return () => {
      cancelled = true;
      link.type = original.type;
      link.href = original.href;
    };
  }, [unread]);

  useEffect(() => {
    const base = document.title.replace(/^\(\d+\+?\) /, "");
    document.title = count > 0 ? `(${count > 99 ? "99+" : count}) ${base}` : base;
    const badge = navigator as BadgeNavigator;
    if (count > 0) void badge.setAppBadge?.(count).catch(() => {});
    else void badge.clearAppBadge?.().catch(() => {});
  }, [count]);
}
