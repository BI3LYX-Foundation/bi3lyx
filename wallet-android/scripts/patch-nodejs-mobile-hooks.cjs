const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const relativeHooks = [
  "install/hooks/both/after-prepare-native-modules-preference.js",
  "install/hooks/both/after-prepare-patch-npm-packages.js",
  "install/hooks/android/after-prepare-create-macOS-builder-helper.js",
];
const gradleFiles = [
  ...["node_modules/nodejs-mobile-cordova", "plugins/nodejs-mobile-cordova"]
    .map((pluginRoot) => path.join(root, pluginRoot, "src/android/build.gradle")),
  path.join(root, "platforms/android/nodejs-mobile-cordova/hellocordova-build.gradle"),
];
const javaFiles = [
  ...["node_modules/nodejs-mobile-cordova", "plugins/nodejs-mobile-cordova"]
    .map((pluginRoot) => path.join(
      root,
      pluginRoot,
      "src/android/java/com/janeasystems/cdvnodejsmobile/NodeJS.java",
    )),
  path.join(
    root,
    "platforms/android/app/src/main/java/com/janeasystems/cdvnodejsmobile/NodeJS.java",
  ),
];
const manifestFiles = [
  ...["node_modules/nodejs-mobile-cordova", "plugins/nodejs-mobile-cordova"]
    .map((pluginRoot) => path.join(root, pluginRoot, "plugin.xml")),
];
const pluginRoots = [
  path.join(root, "node_modules/nodejs-mobile-cordova"),
  path.join(root, "plugins/nodejs-mobile-cordova"),
];

for (const pluginRoot of pluginRoots) {
  for (const relativeHook of relativeHooks) {
    const hookPath = path.join(pluginRoot, relativeHook);
    if (!fs.existsSync(hookPath)) continue;
    const source = fs.readFileSync(hookPath, "utf8");
    const oldCall = "new platformAPI()";
    const replacement = "new platformAPI(platform, platformPath)";
    if (source.includes(oldCall)) {
      fs.writeFileSync(hookPath, source.replaceAll(oldCall, replacement));
    } else if (!source.includes(replacement)) {
      throw new Error(`Unsupported Node.js Mobile Cordova hook API: ${relativeHook}`);
    }
  }

  for (const gradlePath of gradleFiles) {
    if (!fs.existsSync(gradlePath)) continue;
    const source = fs.readFileSync(gradlePath, "utf8");
    const oldMinimum = "ext.cdvMinSdkVersion = 22";
    const supportedMinimum = "ext.cdvMinSdkVersion = 24";
    if (source.includes(oldMinimum)) {
      fs.writeFileSync(gradlePath, source.replace(oldMinimum, supportedMinimum));
    } else if (!source.includes(supportedMinimum)) {
      throw new Error(`Unsupported Node.js Mobile Android minimum SDK setting: ${gradlePath}`);
    }
  }

  for (const javaPath of javaFiles) {
    if (!fs.existsSync(javaPath)) continue;
    const source = fs.readFileSync(javaPath, "utf8");
    const oldCheck = "if (BuildConfig.DEBUG) {";
    const replacement =
      "if ((context.getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {";
    if (source.includes(oldCheck)) {
      fs.writeFileSync(javaPath, source.replace(oldCheck, replacement));
    } else if (!source.includes(replacement)) {
      throw new Error(`Unsupported Node.js Mobile Android debug flag check: ${javaPath}`);
    }
  }

  for (const manifestPath of manifestFiles) {
    if (!fs.existsSync(manifestPath)) continue;
    const source = fs.readFileSync(manifestPath, "utf8");
    const unnecessaryPermissions = [
      '<uses-permission android:name="android.permission.WRITE_INTERNAL_STORAGE" />',
      '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" />',
    ];
    const present = unnecessaryPermissions.filter((permission) => source.includes(permission));
    if (present.length === unnecessaryPermissions.length) {
      fs.writeFileSync(
        manifestPath,
        unnecessaryPermissions.reduce((patched, permission) => patched.replace(permission, ""), source),
      );
    } else if (present.length !== 0) {
      throw new Error(`Unexpected Node.js Mobile storage permission declarations: ${manifestPath}`);
    }
  }
}
