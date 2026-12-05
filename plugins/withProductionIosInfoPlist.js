const { withInfoPlist } = require('expo/config-plugins');

const isStandaloneRelease = () =>
  process.env.BESPOTTED_PRODUCTION_RELEASE === '1' ||
  process.env.BESPOTTED_PRODUCTION_RELEASE === 'true' ||
  process.env.BESPOTTED_QA_RELEASE === '1' ||
  process.env.BESPOTTED_QA_RELEASE === 'true' ||
  process.env.BESPOTTED_PERFORMANCE_BUILD === '1' ||
  process.env.BESPOTTED_PERFORMANCE_BUILD === 'true';

const devLauncherLocalNetworkDescription =
  'Expo Dev Launcher uses the local network to discover and connect to development servers running on your computer.';

module.exports = (config) =>
  withInfoPlist(config, (modConfig) => {
    if (!isStandaloneRelease()) return modConfig;

    const infoPlist = modConfig.modResults;
    delete infoPlist.NSLocationAlwaysAndWhenInUseUsageDescription;
    delete infoPlist.NSLocationAlwaysUsageDescription;
    delete infoPlist.NSMotionUsageDescription;
    delete infoPlist.NSFaceIDUsageDescription;

    const bonjourServices = (infoPlist.NSBonjourServices ?? []).filter(
      (service) =>
        typeof service !== 'string' ||
        service.toLowerCase().replace(/\.$/, '') !== '_expo._tcp',
    );
    if (bonjourServices.length) {
      infoPlist.NSBonjourServices = bonjourServices;
    } else {
      delete infoPlist.NSBonjourServices;
    }
    if (
      infoPlist.NSLocalNetworkUsageDescription ===
      devLauncherLocalNetworkDescription
    ) {
      delete infoPlist.NSLocalNetworkUsageDescription;
    }

    const appTransportSecurity = infoPlist.NSAppTransportSecurity ?? {};
    appTransportSecurity.NSAllowsArbitraryLoads = false;
    appTransportSecurity.NSAllowsLocalNetworking = false;
    delete appTransportSecurity.NSExceptionDomains;
    infoPlist.NSAppTransportSecurity = appTransportSecurity;

    if (
      Array.isArray(infoPlist.UIBackgroundModes) &&
      infoPlist.UIBackgroundModes.length === 0
    ) {
      delete infoPlist.UIBackgroundModes;
    }

    return modConfig;
  });
