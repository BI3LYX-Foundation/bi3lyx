import { createRequire } from "node:module";
import { createAndroidWalletService } from "./wallet-service.js";

const require = createRequire(import.meta.url);
const bridge = require("cordova-bridge");
const walletService = createAndroidWalletService({
  dataDirectory: bridge.app.datadir(),
});

bridge.channel.on("message", async (message) => {
  if (!message || !Number.isSafeInteger(message.id) ||
      typeof message.action !== "string" || !message.payload || typeof message.payload !== "object") {
    return;
  }
  try {
    bridge.channel.send({
      id: message.id,
      result: await walletService.handle(message.action, message.payload),
    });
  } catch (error) {
    bridge.channel.send({
      id: message.id,
      error: error instanceof Error ? error.message : "Local wallet operation failed",
    });
  }
});
