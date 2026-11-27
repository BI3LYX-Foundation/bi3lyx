import { readFile } from "node:fs/promises";

export const CORE_RPC_METHODS = [
  "getblockchaininfo",
  "getnetworkinfo",
  "getblockhash",
  "getblock",
] as const;

export type CoreRpcMethod = (typeof CORE_RPC_METHODS)[number];
export type CoreRpc = (method: CoreRpcMethod, params?: unknown[]) => Promise<unknown>;

const RPC_URL = "http://127.0.0.1:19332/";
const COOKIE_PATH = "/home/khaled/bi3lyx-mainnet/.cookie";
const RPC_TIMEOUT_MS = 2_500;
const MAX_RPC_RESPONSE_BYTES = 2 * 1024 * 1024;

export class CoreRpcError extends Error {
  constructor(
    readonly code: "unavailable" | "invalid-response",
  ) {
    super(code);
  }
}

async function readBoundedBody(response: Response): Promise<string> {
  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_RPC_RESPONSE_BYTES) {
    throw new CoreRpcError("invalid-response");
  }

  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_RPC_RESPONSE_BYTES) {
      await reader.cancel();
      throw new CoreRpcError("invalid-response");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export const coreRpc: CoreRpc = async (method, params = []) => {
  if (!CORE_RPC_METHODS.includes(method)) {
    throw new CoreRpcError("unavailable");
  }

  try {
    const cookie = (await readFile(COOKIE_PATH, "utf8")).trim();
    if (!/^[^:\s]{1,128}:[^\s]{1,128}$/u.test(cookie)) {
      throw new CoreRpcError("unavailable");
    }

    const response = await fetch(RPC_URL, {
      method: "POST",
      cache: "no-store",
      signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${Buffer.from(cookie).toString("base64")}`,
      },
      body: JSON.stringify({ jsonrpc: "1.0", id: "bi3lyx-explorer", method, params }),
    });
    const body = await readBoundedBody(response);
    if (!response.ok) throw new CoreRpcError("unavailable");
    const parsed: unknown = JSON.parse(body);
    if (!parsed || typeof parsed !== "object" || !("result" in parsed) || "error" in parsed && parsed.error !== null) {
      throw new CoreRpcError("invalid-response");
    }
    return parsed.result;
  } catch (error) {
    if (error instanceof CoreRpcError) throw error;
    throw new CoreRpcError("unavailable");
  }
};
