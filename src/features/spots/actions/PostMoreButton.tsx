import React from "react";
import { View } from "react-native";

import { Menu, useMenu, type MenuItem } from "../../../ui/overlays/Menu";
import { PostActionButton, type PostActionSize } from "./PostActionButton";

// The rare actions of a reply (edit, delete, report) in one "more" menu, so
// the action row keeps one quiet icon for them.
export function PostMoreButton({
  label,
  items,
  size,
}: {
  label: string;
  items: readonly MenuItem[];
  size?: PostActionSize;
}) {
  const menu = useMenu();
  if (!items.length) return null;
  return (
    <View ref={menu.anchorRef} collapsable={false}>
      <PostActionButton icon="dots-horizontal" label={label} size={size} menu={{ expanded: menu.open }} onPress={menu.toggle} />
      {menu.open ? <Menu anchor={menu.anchorRef} label={label} items={items} onClose={menu.close} /> : null}
    </View>
  );
}
