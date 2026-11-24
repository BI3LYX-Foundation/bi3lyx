import { join } from "node:path";
import { pathToFileURL } from "node:url";

export function getAppEntryUrl(appDirectory) {
  return pathToFileURL(join(appDirectory, "index.html")).href;
}
