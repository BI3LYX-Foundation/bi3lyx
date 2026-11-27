import { join } from "node:path";

export const ISOLATED_TEST_PROFILE = Object.freeze({
  appName: "BI3LYX Wallet Test",
  appId: "org.bi3lyx.wallet.test",
  directoryName: "bi3lyx-wallet-test",
});

export function configureIsolatedTestProfile(app) {
  const appData = app.getPath("appData");
  const userData = join(appData, ISOLATED_TEST_PROFILE.directoryName);
  app.setName(ISOLATED_TEST_PROFILE.appName);
  app.setAppUserModelId(ISOLATED_TEST_PROFILE.appId);
  app.setPath("userData", userData);
  app.setPath("sessionData", join(userData, "Session"));
  return Object.freeze({ ...ISOLATED_TEST_PROFILE, userData });
}
