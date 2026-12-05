import React from "react";
import { Text, View } from "react-native";

import type { AppLanguage, ProfileTab, UserProfile, UserSummary } from "../../app/types";
import type { COPY } from "../../i18n/copy";
import { copyOrOriginal } from "../../lib/imageSizes";
import { mediaUrlFor } from "../../lib/media";
import { EmptyState } from "../../ui/lists/EmptyState";
import { useUiTheme } from "../../ui/theme/UiTheme";
import { space, type } from "../../ui/tokens/webTokens";
import { peopleListNote, splitFollowBack } from "../map/profile/profileLogic";
import { FollowButton } from "./FollowButton";
import { FRIENDS_PRIVACY_COPY } from "./friendsPrivacyCopy";
import { PersonRow } from "./PersonRow";

export type ProfilePeopleProps = {
  copy: (typeof COPY)[AppLanguage];
  language: AppLanguage;
  profile: Pick<UserProfile, "mine" | "friendsListVisible" | "friendsListPublic">;
  tab: ProfileTab;
  people: UserSummary[];
  onOpen: (userId: string) => void;
  onFollow: (userId: string, isFollowing: boolean) => void;
};

function Heading({ title, help }: { title: string; help?: string }) {
  const { colors } = useUiTheme();
  return (
    <View style={{ gap: 2, paddingTop: space[4], paddingHorizontal: space[4], paddingBottom: space[2], borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <Text accessibilityRole="header" style={[type.body, { fontWeight: "700", color: colors.textPrimary }]}>
        {title}
      </Text>
      {help ? <Text style={[type.caption, { color: colors.textSecondary }]}>{help}</Text> : null}
    </View>
  );
}

// webapp ProfilePeople: the Znajomi and Obserwowani tabs. Your own Znajomi
// tab lists people you do not follow back yet first, so you can follow back.
export function ProfilePeople({ copy, language, profile, tab, people, onOpen, onFollow }: ProfilePeopleProps) {
  const { colors } = useUiTheme();
  const note = peopleListNote(profile);
  const noteText = note ? FRIENDS_PRIVACY_COPY[language].notes[note] : "";
  if (note === "private") return <EmptyState title={noteText} />;
  const { followBack, rest } = splitFollowBack(people, profile.mine && tab === "friends");
  const row = (person: UserSummary) => (
    <PersonRow
      key={person.id}
      person={{ ...person, avatarUri: mediaUrlFor(copyOrOriginal(person.avatarUrl, person.avatarSmallUrl)) }}
      openLabel={copy.openProfile}
      onOpen={() => onOpen(person.id)}
      action={!person.mine ? <FollowButton quiet person={person} copy={copy} onToggle={() => onFollow(person.id, person.isFollowing)} /> : null}
    />
  );
  return (
    <>
      {noteText ? (
        <Text style={[type.caption, { paddingVertical: space[3], paddingHorizontal: space[4], borderBottomWidth: 1, borderBottomColor: colors.border, color: colors.textSecondary }]}>
          {noteText}
        </Text>
      ) : null}
      {!people.length ? (
        <EmptyState title={copy.noPeople} />
      ) : !followBack.length ? (
        rest.map(row)
      ) : (
        <>
          <View accessibilityLabel={copy.followsYou}>
            <Heading title={copy.followsYou} help={copy.followsYouHelp} />
            {followBack.map(row)}
          </View>
          {rest.length ? (
            <View accessibilityLabel={copy.friends}>
              <Heading title={copy.friends} />
              {rest.map(row)}
            </View>
          ) : null}
        </>
      )}
    </>
  );
}
