import assert from "node:assert/strict";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { getAppEntryUrl } from "../app-path.js";

test("encodes app installation paths containing spaces as file URLs", () => {
  const appDirectory = join(tmpdir(), "BI3LYX Wallet Install");
  const entryUrl = getAppEntryUrl(appDirectory);

  assert.equal(new URL(entryUrl).protocol, "file:");
  assert.equal(fileURLToPath(entryUrl), join(appDirectory, "index.html"));
  assert.match(entryUrl, /%20/u);
});
