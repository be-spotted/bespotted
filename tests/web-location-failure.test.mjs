import assert from "node:assert/strict";
import { register } from "node:module";
import test from "node:test";

register("./support/ts-extension-loader.mjs", import.meta.url);

class GeolocationPositionError extends Error {
  PERMISSION_DENIED = 1;
  POSITION_UNAVAILABLE = 2;
  TIMEOUT = 3;
  constructor(code) {
    super("geolocation");
    this.code = code;
  }
}
globalThis.GeolocationPositionError = GeolocationPositionError;

const { locationFailureOf } = await import("../webapp/src/features/map/controller/locationFailure.ts");
const { LOCATION_FAILURE_REASON } = await import("../src/features/map/location/locationLogic.ts");

test("web: a geolocation error is reported by its code, a code error as exception", () => {
  const reason = (error) => {
    const failure = locationFailureOf(error);
    return failure ? LOCATION_FAILURE_REASON[failure] : "exception";
  };
  assert.equal(reason(new GeolocationPositionError(1)), "permission_denied");
  assert.equal(reason(new GeolocationPositionError(2)), "unavailable");
  assert.equal(reason(new GeolocationPositionError(3)), "timeout");
  assert.equal(reason(new TypeError("flyTo")), "exception");
  assert.equal(reason({ code: 2 }), "exception");
});
