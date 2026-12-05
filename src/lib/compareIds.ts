// The order of post ids, which are plain ASCII: localeCompare gives the same
// one but builds a collator per call, which is slow on Android.
export const compareIds = <T extends { id: string }>(a: T, b: T) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
