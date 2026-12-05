import type { AppLanguage } from "@shared/app/types";
import type { HubPlace } from "@shared/features/map/placeHubs";
import { hubCountLabel, postCountLabel } from "@shared/features/map/spotPin";

import { onMarkerTap } from "./spotNoteElement";
import { drawHubPin } from "./spotPinImages";

// A place hub: the same square other groups draw, with the place in a note above
// it. Plain DOM because maplibre markers own their element.
export function placeHubElement(hubId: string, onOpen: () => void) {
  const root = document.createElement("div");
  root.className = "place-hub";
  root.dataset.hubId = hubId;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "place-hub-button";
  onMarkerTap(button, onOpen);
  const note = document.createElement("span");
  note.className = "spot-note-body place-hub-note";
  const tail = document.createElement("span");
  tail.className = "spot-note-tail";
  const square = document.createElement("span");
  square.className = "place-hub-square";
  button.append(note, tail, square);
  root.appendChild(button);
  return root;
}

export function updatePlaceHubElement(
  root: HTMLElement,
  place: HubPlace,
  spotCount: number,
  language: AppLanguage,
  pinScale: number,
) {
  const button = root.querySelector<HTMLButtonElement>(".place-hub-button");
  const note = root.querySelector<HTMLElement>(".place-hub-note");
  const square = root.querySelector<HTMLElement>(".place-hub-square");
  if (!button || !note || !square) return;
  const posts = postCountLabel(spotCount, language);
  // The square under the note already shows the count. A city square that
  // took in its neighbours says so, so its count is not read as the city's.
  const name = place.mergedCities ? `${place.name} +${place.mergedCities}` : place.name;
  if (place.mergedCities) {
    // The count stays whole; only a long name takes the ellipsis.
    const own = document.createElement("span");
    own.className = "place-hub-name";
    own.textContent = place.name;
    const more = document.createElement("span");
    more.className = "place-hub-more";
    more.textContent = `+${place.mergedCities}`;
    note.replaceChildren(own, more);
  } else {
    note.textContent = name;
  }
  root.style.setProperty("--pin-scale", String(pinScale));
  const label = hubCountLabel(spotCount);
  if (square.dataset.count !== label) {
    square.dataset.count = label;
    square.replaceChildren(drawHubPin(label));
  }
  button.setAttribute("aria-label", `${name}, ${posts}`);
}
