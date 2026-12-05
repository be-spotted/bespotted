import { mdiDotsHorizontal } from "@mdi/js";

import { Menu, useMenu, type MenuItem } from "../../../ui/Menu";
import { PostActionButton, type PostActionSize } from "./PostActionButton";

// The rare actions of a reply (edit, delete, report) in one "more" menu, so
// the action row keeps one quiet icon for them.
export function PostMoreButton({
  label,
  items,
  size,
}: {
  label: string;
  items: MenuItem[];
  size?: PostActionSize;
}) {
  const menu = useMenu<HTMLButtonElement>();
  if (!items.length) return null;
  return (
    <>
      <PostActionButton
        buttonRef={menu.anchorRef}
        icon={mdiDotsHorizontal}
        label={label}
        size={size}
        menu={{ expanded: menu.open }}
        onClick={menu.toggle}
      />
      {menu.open ? <Menu anchor={menu.anchorRef} label={label} items={items} onClose={menu.close} /> : null}
    </>
  );
}
