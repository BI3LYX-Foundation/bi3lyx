#!/usr/bin/env node

const fs = require("node:fs");
const path = require("node:path");

const manifestPath = path.join(
  process.cwd(),
  "platforms",
  "android",
  "app",
  "src",
  "main",
  "AndroidManifest.xml",
);
const permissions = new Set([
  "android.permission.READ_EXTERNAL_STORAGE",
  "android.permission.WRITE_EXTERNAL_STORAGE",
  "android.permission.WRITE_INTERNAL_STORAGE",
]);

if (!fs.existsSync(manifestPath)) {
  throw new Error(`Android manifest was not generated: ${manifestPath}`);
}

const manifest = fs.readFileSync(manifestPath, "utf8");
const filtered = manifest.replace(
  /^\s*<uses-permission\b[^>]*android:name="([^"]+)"[^>]*\/>\s*$/gmu,
  (declaration, permission) => permissions.has(permission) ? "" : declaration,
);
fs.writeFileSync(manifestPath, filtered);
