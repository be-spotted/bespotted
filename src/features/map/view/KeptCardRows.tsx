import React, { useRef } from "react";
import { StyleSheet, View } from "react-native";

import { FeedCardRow } from "./FeedCardRow";

type RowProps = React.ComponentProps<typeof FeedCardRow>;

const Row = React.memo(FeedCardRow);

// One card row per feed that was shown. A feed shown before comes back with
// its cards already built: a switch builds no cards it built before. The
// other rows keep the props they last had and are hidden by display, so they
// neither draw nor render. A topic list shows in the row of the feed it
// replaced, which gives that feed's card back when the topic closes.
export function KeptCardRows({ feed, ...props }: RowProps & { feed: string }) {
  const kept = useRef(new Map<string, RowProps>());
  const shownFeed = useRef(feed);
  if (!props.topic) shownFeed.current = feed;
  const shown = shownFeed.current;
  // Every row but the first is made by a switch to its feed.
  const switchedTo = kept.current.get(shown)?.switchedTo ?? kept.current.size > 0;
  kept.current.set(shown, { ...props, switchedTo });
  return (
    <>
      {[...kept.current].map(([key, row]) => (
        <View key={key} style={key === shown ? null : styles.hidden}>
          <Row {...row} />
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({ hidden: { display: "none" } });
