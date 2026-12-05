import { startGrowLead } from "../../../ui/motion/growLead";
import { boxOfView, markOrigin } from "../../../ui/motion/tapOrigin";
import { postCover } from "./postCover";

// A card or a row opens its post: the post grows out of it from this frame
// on, and what floats over the map hides with it, before React renders the
// post (growLead.ts).
export function growPostFrom(view: { current: unknown }, radius: number) {
  const box = boxOfView(view.current, radius);
  if (!box) return;
  markOrigin(box, () => boxOfView(view.current, radius));
  if (
    startGrowLead(box, () => {
      postCover.value = 0;
    })
  )
    postCover.value = 1;
}
