// A post whose time ends while its pin is on the map goes out,
// docs/UI_GUIDELINES.md "Motion and feedback": the pin draws in a little and
// sinks into its tip, the landing played backwards. The app starts it, so it
// has no spring. The numbers live here for the web and the app.
export const pinOutMotion = {
  ms: 440,
  // First the pin draws in: a little narrower and taller.
  drawIn: { x: 0.96, y: 1.03, share: 0.3 },
  // It is whole until here, then fades out over the rest of the way down.
  fadeFromShare: 0.55,
  // A clock that fires this late (a tab that slept) only takes the pin away.
  lateMs: 3000,
} as const;
