import * as Application from "expo-application";
import Constants from "expo-constants";
import * as Device from "expo-device";
import { getLocales } from "expo-localization";
import { Platform } from "react-native";

import type { AnalyticsPropertyValue } from "./analyticsConsent";

const deviceClasses: Partial<Record<Device.DeviceType, string>> = {
  [Device.DeviceType.DESKTOP]: "desktop",
  [Device.DeviceType.PHONE]: "phone",
  [Device.DeviceType.TABLET]: "tablet",
  [Device.DeviceType.TV]: "tv",
  [Device.DeviceType.UNKNOWN]: "unknown",
};

const osMajorVersion = Device.osVersion?.split(".", 1)[0] || "unknown";

export const deviceLanguage =
  getLocales()[0]?.languageCode === "en" ? "en" : "pl";

export const technicalProperties: Record<string, AnalyticsPropertyValue> = {
  app_build: Application.nativeBuildVersion ?? "unknown",
  app_version: Constants.expoConfig?.version ?? "unknown",
  device_class: Device.deviceType
    ? (deviceClasses[Device.deviceType] ?? "unknown")
    : "unknown",
  is_physical_device: Device.isDevice,
  os_major_version: osMajorVersion,
  platform: Platform.OS,
};
