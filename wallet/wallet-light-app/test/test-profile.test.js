import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import {
  configureIsolatedTestProfile,
  ISOLATED_TEST_PROFILE,
} from "../test-profile.js";

test("isolates the Electron test profile and app identity", () => {
  const calls = [];
  const appData = "/home/test/.config";
  const app = {
    getPath: (name) => name === "appData" ? appData : "",
    setName: (name) => calls.push(["name", name]),
    setAppUserModelId: (id) => calls.push(["appId", id]),
    setPath: (name, path) => calls.push([name, path]),
  };

  const profile = configureIsolatedTestProfile(app);
  assert.deepEqual(profile, {
    appName: "BI3LYX Wallet Test",
    appId: "org.bi3lyx.wallet.test",
    directoryName: "bi3lyx-wallet-test",
    userData: join(appData, "bi3lyx-wallet-test"),
  });
  assert.deepEqual(calls, [
    ["name", "BI3LYX Wallet Test"],
    ["appId", "org.bi3lyx.wallet.test"],
    ["userData", join(appData, "bi3lyx-wallet-test")],
    ["sessionData", join(appData, "bi3lyx-wallet-test", "Session")],
  ]);
  assert.notEqual(ISOLATED_TEST_PROFILE.directoryName, "BI3LYX Wallet Experimental");
});
