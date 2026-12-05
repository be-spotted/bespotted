import { useStoreValue, valueStore } from "../../../lib/valueStore";

// Whether the feed has another page. Read when the list or the cards near
// their end, and drawn only as the list's end note, so a load that learns it
// renders the list, not the map screen.
export const feedMore = valueStore(true);
export const useFeedHasMore = () => useStoreValue(feedMore);
