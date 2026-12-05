// Where the profile screen is drawn. The post is a lower layer than the
// profile (PortalHost), so a post opened from a profile row closes the
// profile; drawn away at once, the map showed around the post's grow. Left
// for a post, the profile stays drawn under it, untouchable, until the post
// is closed or the profile is back on top (Back restores it, see
// mapBackScenes.ts), so it never mounts again in between.
export type ProfilePlace = "open" | "underPost" | null;

export const profilePlace = (open: boolean, leftForPost: boolean): ProfilePlace =>
  open ? "open" : leftForPost ? "underPost" : null;

export const staysUnderPost = (leftForPost: boolean, open: boolean, postOpen: boolean) => leftForPost && !open && postOpen;
