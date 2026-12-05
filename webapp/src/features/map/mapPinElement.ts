// The search result and the draft post: a DOM pin with an optional label.
export const pinElement = (className: string, label?: string) => {
  const root = document.createElement("div");
  root.className = `map-pin ${className}`;
  if (label) {
    const bubble = document.createElement("div");
    bubble.className = "map-pin-label md-label-medium";
    bubble.textContent = label;
    root.appendChild(bubble);
  }
  const head = document.createElement("div");
  head.className = "map-pin-head";
  head.innerHTML =
    '<svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12,6.5A2.5,2.5 0 0,1 14.5,9A2.5,2.5 0 0,1 12,11.5A2.5,2.5 0 0,1 9.5,9A2.5,2.5 0 0,1 12,6.5M12,2A7,7 0 0,1 19,9C19,14.25 12,22 12,22C12,22 5,14.25 5,9A7,7 0 0,1 12,2Z"/></svg>';
  root.appendChild(head);
  const stem = document.createElement("div");
  stem.className = "map-pin-stem";
  root.appendChild(stem);
  const point = document.createElement("div");
  point.className = "map-pin-point";
  root.appendChild(point);
  return root;
};
