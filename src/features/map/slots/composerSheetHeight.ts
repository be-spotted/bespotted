// The docked composer sheet's height at its current stop, or null while no
// sheet is docked, so the map puts the new pin in the middle of the map left
// above the sheet at the height the person sees: lowered to move the pin, or
// at its usual stop. Outside React state: read only when the camera moves.
let docked: number | null = null;

export const composerSheet = {
  height: () => docked,
  set: (height: number | null) => {
    docked = height;
  },
};
