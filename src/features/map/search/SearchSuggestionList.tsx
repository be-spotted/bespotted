import React from "react";
import { Text, View } from "react-native";

import type { AppLanguage, SearchSuggestion } from "../../../app/types";
import { COPY } from "../../../i18n/copy";
import { SEARCH_COPY } from "../../../i18n/searchCopy";
import { mediaUrlFor } from "../../../lib/media";
import { Icon, type IconName } from "../../../ui/controls/Icon";
import { Spinner } from "../../../ui/controls/Spinner";
import { Avatar } from "../../../ui/lists/Avatar";
import { ListRow } from "../../../ui/lists/ListRow";
import { useUiTheme } from "../../../ui/theme/UiTheme";
import { space, type } from "../../../ui/tokens/webTokens";
import { MAP_COPY } from "../mapCopy";
import { SearchPanel } from "./SearchPanel";
import type { SuggestionView } from "./searchSuggestionView";

type Kind = SearchSuggestion["kind"];

// webapp SearchSuggestionList KIND_ICON: one pin for every place, and a post
// is the post glyph, never a pin, since a pin is a place.
const KIND_ICON: Record<Exclude<Kind, "profile">, IconName> = {
  hub: "map-marker-outline",
  spot: "message-text-outline",
  place: "map-marker-outline",
  topic: "pound",
};

const KIND_LABEL = {
  profile: "profileSuggestion",
  hub: "hubSuggestion",
  spot: "spotSuggestion",
  place: "placeSuggestion",
  topic: "topicSuggestion",
} as const satisfies Record<Kind, keyof (typeof COPY)[AppLanguage]>;

const ICON_BOX = 36;
const STATE_MIN_HEIGHT = 56;
// md-body-small, the loading row's words.
const SMALL = { fontSize: 12, lineHeight: 16 } as const;

function KindIcon({ item }: { item: SearchSuggestion }) {
  const { colors } = useUiTheme();
  if (item.kind === "profile") return <Avatar uri={mediaUrlFor(item.avatarUrl)} name={item.title} size={ICON_BOX} />;
  return (
    <View
      style={{
        width: ICON_BOX,
        height: ICON_BOX,
        borderRadius: ICON_BOX / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.surfaceHover,
      }}
    >
      <Icon name={KIND_ICON[item.kind]} size={20} color={item.kind === "spot" ? colors.accent : colors.textSecondary} />
    </View>
  );
}

function StateRow({ children }: React.PropsWithChildren) {
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ minHeight: STATE_MIN_HEIGHT, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 14, paddingHorizontal: space[4] }}
    >
      {children}
    </View>
  );
}

// webapp SearchSuggestionList: the dropdown under the search pill, its rows,
// a loading row after them and the empty text only once the query has its
// answer. A guest against a backend without public people search gets a
// line that says why "@name" finds no one.
export function SearchSuggestionList({
  language,
  view,
  query,
  peopleSearchUnavailable,
  placeSearchFailed,
  maxHeight,
  onSelect,
}: {
  language: AppLanguage;
  view: SuggestionView;
  query: string;
  peopleSearchUnavailable: boolean;
  placeSearchFailed: boolean;
  maxHeight: number;
  onSelect: (item: SearchSuggestion) => void;
}) {
  const { colors } = useUiTheme();
  const t = COPY[language];
  const copy = SEARCH_COPY[language];
  const guestPeople = peopleSearchUnavailable && query.startsWith("@") && !view.showLoading && !view.stale;
  // A failed place lookup is said after the rows that did load (posts, people),
  // where the loading row was, and never as "nothing found".
  const failed = placeSearchFailed && !view.showLoading && !view.stale && !guestPeople;
  const empty = guestPeople ? copy.peopleNeedAccount : failed ? MAP_COPY[language].placeSearchFailed : view.showEmpty ? copy.nothingFound(query) : "";
  return (
    <SearchPanel maxHeight={maxHeight}>
      {view.items.map((item, index) => (
        <ListRow
          key={`${item.kind}-${item.id}-${index}`}
          dense
          centered
          divider={false}
          leading={<KindIcon item={item} />}
          title={item.title}
          subtitle={item.subtitle || undefined}
          trailing={t[KIND_LABEL[item.kind]]}
          openLabel={[item.title, item.subtitle, t[KIND_LABEL[item.kind]]].filter(Boolean).join(", ")}
          onOpen={() => onSelect(item)}
        />
      ))}
      {view.showLoading ? (
        <StateRow>
          <Spinner size={18} />
          <Text style={[SMALL, { color: colors.textSecondary }]}>{t.searchingPlaces}</Text>
        </StateRow>
      ) : null}
      {empty ? (
        <StateRow>
          <Text style={[type.body, { flex: 1, color: colors.textSecondary }]}>{empty}</Text>
        </StateRow>
      ) : null}
    </SearchPanel>
  );
}
