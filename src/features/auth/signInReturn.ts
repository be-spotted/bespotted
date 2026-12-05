// The post open when a guest asked to sign in: the signed-in map opens it
// again, as the web comes back to that post's link (webapp useCoreController.ts).
let returnSpotId: string | null = null;

export function rememberSignInReturn(spotId: string | null) {
  returnSpotId = spotId;
}

export function takeSignInReturn() {
  const spotId = returnSpotId;
  returnSpotId = null;
  return spotId;
}
