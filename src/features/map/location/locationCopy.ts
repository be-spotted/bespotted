import type { AppLanguage } from "../../../app/types";

export type LocationCopy = {
  locatingOnMap: string;
  locationApproximate: string;
  locationBlocked: string;
  locationBlockedInBrowser: string;
  locationDenied: string;
  locationServicesOff: string;
  locationTimeout: string;
  locationUnavailable: string;
};

export const LOCATION_COPY: Record<AppLanguage, LocationCopy> = {
  pl: {
    locatingOnMap: "Szukam Twojej lokalizacji...",
    locationApproximate: "Pokazuję ostatnią znaną lokalizację.",
    locationBlocked:
      "Dostęp do lokalizacji jest zablokowany. Włącz go w ustawieniach telefonu.",
    locationBlockedInBrowser: "Lokalizacja jest zablokowana. Zezwól na nią w ustawieniach strony w przeglądarce.",
    locationDenied: "Włącz dostęp do lokalizacji, aby pokazać Twoją okolicę.",
    locationServicesOff: "Włącz usługi lokalizacji w ustawieniach urządzenia.",
    locationTimeout:
      "Nie udało się ustalić pozycji na czas. Wyjdź na zewnątrz i spróbuj ponownie.",
    locationUnavailable:
      "Nie udało się pobrać lokalizacji. Sprawdź usługi lokalizacji.",
  },
  en: {
    locatingOnMap: "Finding your location...",
    locationApproximate: "Showing your last known location.",
    locationBlocked:
      "Location access is blocked. Turn it on in your phone settings.",
    locationBlockedInBrowser: "Location is blocked. Allow it in your browser's site settings.",
    locationDenied: "Allow location access to show your neighborhood.",
    locationServicesOff: "Turn on location services in your device settings.",
    locationTimeout:
      "Could not get a position in time. Step outside and try again.",
    locationUnavailable: "Could not get your location. Check location services.",
  },
};
