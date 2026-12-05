export const locationFailureOf = (error: unknown) => {
  if (typeof GeolocationPositionError === "undefined" || !(error instanceof GeolocationPositionError)) return null;
  if (error.code === error.PERMISSION_DENIED) return "denied";
  return error.code === error.TIMEOUT ? "timeout" : "unavailable";
};
