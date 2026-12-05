import React, { useState } from "react";
import { View } from "react-native";

import type { AppLanguage } from "../../app/types";
import type { UiGalleryCopy } from "../../i18n/uiGalleryCopy";
import { Button } from "../controls/Button";
import { IconButton } from "../controls/IconButton";
import { Avatar, IconAvatar } from "../lists/Avatar";
import { CountBadge } from "../lists/CountBadge";
import { EmptyState } from "../lists/EmptyState";
import { ListRow } from "../lists/ListRow";
import { PostSkeleton, RowSkeleton } from "../lists/Skeleton";
import { Tabs } from "../lists/Tabs";
import { MoreMenuButton } from "../overlays/Menu";
import { SheetHeader } from "../overlays/Sheet";
import { useUiTheme } from "../theme/UiTheme";
import { space } from "../tokens/webTokens";
import { GalleryRow, GallerySection } from "./GalleryScaffold";

type Feed = "nearby" | "events" | "following";

export function ListsGallery({ copy, language }: { copy: UiGalleryCopy; language: AppLanguage }) {
  const { colors } = useUiTheme();
  const [feed, setFeed] = useState<Feed>("nearby");
  const [profileTab, setProfileTab] = useState<"posts" | "friends">("posts");
  const feeds = [
    { key: "nearby", label: copy.feedNearby },
    { key: "events", label: copy.feedEvents },
    { key: "following", label: copy.feedFollowing },
  ] as const;
  const menuItems = [
    { key: "edit", label: copy.menuEdit, icon: "pencil-outline", onPress: () => {} },
    { key: "report", label: copy.menuReport, icon: "alert-circle-outline", onPress: () => {} },
    { key: "block", label: copy.menuBlock, icon: "account-cancel-outline", tone: "danger", onPress: () => {} },
  ] as const;
  return (
    <>
      <GallerySection title={copy.sectionHeader}>
        <SheetHeader nav={{ kind: "back", language, onPress: () => {} }} title={copy.notifications} subtitle={copy.notificationsNew}>
          <MoreMenuButton label={copy.more} items={menuItems} />
        </SheetHeader>
        <SheetHeader nav={{ kind: "close", language, onPress: () => {} }} title={copy.editProfile} bordered={false}>
          <Button mode="contained" size="compact" label={copy.save} onPress={() => {}} />
        </SheetHeader>
      </GallerySection>

      <GallerySection title={copy.sectionTabs}>
        <Tabs tabs={[{ key: "posts", label: copy.tabPosts }, { key: "friends", label: copy.tabFriends }]} current={profileTab} label={copy.profileTabsLabel} onSelect={setProfileTab} />
        <Tabs tabs={feeds} current={feed} label={copy.feedsLabel} onSelect={setFeed} fit />
        <View style={{ paddingTop: space[3], paddingLeft: space[2] }}>
          <Tabs tabs={feeds} current={feed} label={copy.feedsLabel} onSelect={setFeed} fit compact />
        </View>
        <View style={{ paddingTop: space[3], paddingLeft: space[2] }}>
          <Tabs tabs={feeds} current="events" label={copy.stateFocused} onSelect={() => {}} fit compact focusedKey="following" />
        </View>
      </GallerySection>

      <GallerySection title={copy.sectionRows}>
        <View style={{ borderTopWidth: 1, borderTopColor: colors.border }}>
          <ListRow
            leading={<Avatar name={copy.personName} size={40} />}
            title={copy.personName}
            subtitle={copy.personHandle}
            detail={copy.personDetail}
            onOpen={() => {}}
            action={<Button mode="outlined" size="pill" label={copy.follow} onPress={() => {}} />}
          />
          <ListRow leading={<IconAvatar icon="map-marker-outline" size={40} />} title={copy.placeName} subtitle={copy.placeLine} centered onOpen={() => {}} previewState="pressed" />
          <ListRow leading={<IconAvatar icon="incognito" size={40} label={copy.anonymous} />} title={copy.anonymous} subtitle={copy.stateFocused} centered onOpen={() => {}} previewState="focused" />
        </View>
      </GallerySection>

      <GallerySection title={copy.sectionAvatars}>
        <GalleryRow>
          <Avatar name={copy.personName} size={40} />
          <Avatar name={copy.personName} size={36} />
          <Avatar name={copy.personName} size={28} />
          <Avatar name={copy.personName} size={40} uri="https://invalid.invalid/avatar.png" />
          <IconAvatar icon="incognito" size={40} label={copy.anonymous} />
          <IconAvatar icon="bell-outline" size={28} />
          <View>
            <Avatar name={copy.personName} size={40} />
            <CountBadge count={3} onCorner />
          </View>
          <View>
            <IconButton icon="bell-outline" label={copy.notifications} onPress={() => {}} />
            <CountBadge count={12} onCorner />
          </View>
          <CountBadge count={1} />
          <CountBadge count={9} />
          <CountBadge count={10} />
        </GalleryRow>
      </GallerySection>

      <GallerySection title={copy.sectionEmpty}>
        <EmptyState title={copy.emptySaved} hint={copy.emptySavedHint} />
        <EmptyState icon="cloud-off-outline" title={copy.emptyFailed} action={{ label: copy.retry, onPress: () => {} }} error />
      </GallerySection>

      <GallerySection title={copy.sectionSkeletons}>
        <PostSkeleton label={copy.loadingPosts} rows={2} />
        <RowSkeleton label={copy.loadingPosts} shape="row" rows={2} />
        <RowSkeleton label={copy.loadingPosts} shape="reply" rows={1} />
        <RowSkeleton label={copy.loadingPosts} shape="bubble" rows={2} />
      </GallerySection>
    </>
  );
}
