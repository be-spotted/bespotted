import { spotPictureLimitLoader } from "@shared/lib/pictureLimit";

import { API_URL } from "./config";

export const loadSpotPictureLimit = spotPictureLimitLoader(API_URL);
