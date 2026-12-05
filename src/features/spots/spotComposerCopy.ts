import type { AppLanguage } from "../../app/types";

export const SPOT_COMPOSER_COPY: Record<
  AppLanguage,
  {
    locationPrivacy: string;
      markerMoveLabel: string;
    useCurrentLocation: string;
    contentTitle: string;
    selectedPlace: string;
    selectedPointShort: string;
    privacyShort: string;
    privacyMore: string;
    landsInHub: string;
    myLocation: string;
    movePinHelp: string;
    movePin: string;
    movePinDone: string;
    discardTitle: string;
    discardBody: string;
    discard: string;
    checkingAndPublishing: string;
    savingChanges: string;
    retry: string;
    captionRequired: string;
  }
> = {
  pl: {
    locationPrivacy:
      "Wpis i pin zobaczą inni. Nie wskazuj swojego ani cudzego domu.",
    markerMoveLabel: "Tu pojawi się wpis\nPrzeciągnij, żeby zmienić",
    useCurrentLocation: "Użyj mojej lokalizacji",
    contentTitle: "Dodaj treść",
    selectedPlace: "Miejsce wybrane",
    selectedPointShort: "Wybrany punkt",
    privacyShort: "Inni zobaczą pin. Nie oznaczaj niczyjego domu.",
    privacyMore: "O prywatności miejsca",
    landsInHub: "Trafi do:",
    myLocation: "Moja lokalizacja",
    movePinHelp: "Przesuń pinezkę albo wskaż miejsce na mapie.",
    movePin: "Zmień miejsce",
    movePinDone: "Gotowe",
    discardTitle: "Odrzucić szkic?",
    discardBody: "Lokalizacja, tekst i dodane media zostaną usunięte.",
    discard: "Odrzuć",
    checkingAndPublishing: "Publikujemy…",
    savingChanges: "Zapisujemy…",
    retry: "Spróbuj ponownie",
    captionRequired: "Najpierw coś napisz.",
  },
  en: {
    locationPrivacy:
      "Others will see the post and pin. Don't mark your home or anyone else's.",
    markerMoveLabel: "Your post goes here\nDrag to move",
    useCurrentLocation: "Use my location",
    contentTitle: "Add content",
    selectedPlace: "Place selected",
    selectedPointShort: "Selected point",
    privacyShort: "Others see the pin. Don't mark anyone's home.",
    privacyMore: "About place privacy",
    landsInHub: "Goes to:",
    myLocation: "My location",
    movePinHelp: "Drag the pin or pick a place on the map.",
    movePin: "Change place",
    movePinDone: "Done",
    discardTitle: "Discard draft?",
    discardBody: "The location, text and added media will be removed.",
    discard: "Discard",
    checkingAndPublishing: "Publishing…",
    savingChanges: "Saving…",
    retry: "Try again",
    captionRequired: "Write something first.",
  },
};
