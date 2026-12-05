import { ApiRequestError } from "../../../lib/api/ApiRequestError";

type SpotFailureCopy = "spotUnavailable" | "spotLoadFailed";

// One honest line per case: a post the server says is gone (404, or hidden
// 403/410) is no longer available. The server answers a missing, expired and
// hidden post the same way, so the line never claims it expired. Anything
// else, a lost connection or a server error, is a failed load that may work
// on the next try.
export const spotFailureCopy = (error: unknown): SpotFailureCopy => {
  if (!(error instanceof ApiRequestError)) return "spotLoadFailed";
  if (error.status === 404 || error.status === 403 || error.status === 410) return "spotUnavailable";
  return "spotLoadFailed";
};
