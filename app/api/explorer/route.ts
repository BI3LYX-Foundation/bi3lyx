import { NextResponse, type NextRequest } from "next/server";
import { cachedExplorerValue, explorerService, indexedExplorer, takeExplorerRequest } from "@/lib/explorer-runtime";
import { MAX_LOOKUP_HEIGHT } from "@/lib/explorer-service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
let activeRequests = 0;
const MAX_ACTIVE_REQUESTS = 8;
const BI3_ADDRESS = /^(?:[1-9A-HJ-NP-Za-km-z]{26,35}|bi31[ac-hj-np-z02-9]{6,87})$/iu;

function json(data: unknown, status = 200, cacheControl = "public, max-age=5, stale-while-revalidate=5") {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    },
  });
}

function clientKey(request: NextRequest): string {
  const address = request.headers.get("x-real-ip");
  return address && /^[\da-f:.]{1,64}$/iu.test(address) ? address : "unknown";
}

export async function GET(request: NextRequest) {
  if (activeRequests >= MAX_ACTIVE_REQUESTS) {
    return json({ error: "Explorer is busy; retry shortly." }, 503);
  }
  activeRequests += 1;
  try {
    if (!takeExplorerRequest(clientKey(request))) {
      return json({ error: "Rate limit exceeded; retry shortly." }, 429);
    }

    const query = request.nextUrl.searchParams;
    const type = query.get("type") ?? "overview";
    if (type === "overview" && [...query.keys()].every((key) => key === "type")) {
      return json(await cachedExplorerValue("overview", () => explorerService.getOverview()));
    }
    if (type === "block" && [...query.keys()].every((key) => key === "type" || key === "height" || key === "hash")) {
      const heightValue = query.get("height");
      const hash = query.get("hash") ?? undefined;
      if ((heightValue === null) === (hash === undefined)) {
        return json({ error: "Provide exactly one block height or hash." }, 400);
      }
      if (
        heightValue !== null &&
        (!/^(0|[1-9]\d{0,7})$/u.test(heightValue) || Number(heightValue) > MAX_LOOKUP_HEIGHT)
      ) {
        return json({ error: "Invalid block height." }, 400);
      }
      if (hash !== undefined && !/^[a-f0-9]{64}$/iu.test(hash)) {
        return json({ error: "Invalid block hash." }, 400);
      }
      const key = `block:${heightValue ?? hash}`;
      const block = await cachedExplorerValue(key, () =>
        explorerService.getBlock(heightValue === null ? { hash } : { height: Number(heightValue) }),
      );
      return json(block);
    }
    if (type === "transaction" && query.get("txid") && [...query.keys()].every((key) => key === "type" || key === "txid")) {
      const txid = query.get("txid")!;
      if (!/^[a-f0-9]{64}$/iu.test(txid)) return json({ error: "Invalid transaction ID." }, 400);
      return json(await cachedExplorerValue(`transaction:${txid}`, () => explorerService.findTransaction(txid)));
    }
    if (type === "index-status" && [...query.keys()].every((key) => key === "type")) {
      return json(await cachedExplorerValue("index-status", async () => indexedExplorer.status()));
    }
    if (type === "blocks" && [...query.keys()].every((key) => ["type", "before", "limit"].includes(key))) {
      const beforeValue = query.get("before");
      const limitValue = query.get("limit");
      if (beforeValue !== null &&
        (!/^(0|[1-9]\d{0,7})$/u.test(beforeValue) || Number(beforeValue) > MAX_LOOKUP_HEIGHT)) {
        return json({ error: "Invalid block cursor." }, 400);
      }
      if (limitValue !== null && !/^(?:[1-9]\d?|100)$/u.test(limitValue)) {
        return json({ error: "Invalid page size." }, 400);
      }
      const before = beforeValue === null ? undefined : Number(beforeValue);
      const limit = limitValue === null ? 20 : Number(limitValue);
      return json(await cachedExplorerValue(`blocks:${before ?? "latest"}:${limit}`, async () =>
        indexedExplorer.blocks(before, limit)));
    }
    if (type === "indexed-block" && [...query.keys()].every((key) => ["type", "height", "hash"].includes(key))) {
      const heightValue = query.get("height");
      const hash = query.get("hash") ?? undefined;
      if ((heightValue === null) === (hash === undefined)) {
        return json({ error: "Provide exactly one block height or hash." }, 400);
      }
      if (heightValue !== null &&
        (!/^(0|[1-9]\d{0,7})$/u.test(heightValue) || Number(heightValue) > MAX_LOOKUP_HEIGHT)) {
        return json({ error: "Invalid block height." }, 400);
      }
      if (hash !== undefined && !/^[a-f0-9]{64}$/iu.test(hash)) {
        return json({ error: "Invalid block hash." }, 400);
      }
      const key = `indexed-block:${heightValue ?? hash}`;
      const block = await cachedExplorerValue(key, async () =>
        indexedExplorer.block(heightValue === null ? { hash: hash?.toLowerCase() } : { height: Number(heightValue) }));
      return block ? json(block) : json({ error: "Block not found in indexed data." }, 404);
    }
    if (type === "indexed-transaction" && query.get("txid") &&
      [...query.keys()].every((key) => key === "type" || key === "txid")) {
      const txid = query.get("txid")!;
      if (!/^[a-f0-9]{64}$/iu.test(txid)) return json({ error: "Invalid transaction ID." }, 400);
      const normalizedTxid = txid.toLowerCase();
      const transaction = await cachedExplorerValue(`indexed-transaction:${normalizedTxid}`, async () =>
        indexedExplorer.transaction(normalizedTxid));
      return transaction ? json(transaction) : json({ error: "Transaction not found in indexed data." }, 404);
    }
    if (type === "address" && query.get("address") &&
      [...query.keys()].every((key) => ["type", "address", "limit", "offset"].includes(key))) {
      const address = query.get("address")!;
      const limitValue = query.get("limit");
      const offsetValue = query.get("offset");
      if (!BI3_ADDRESS.test(address)) return json({ error: "Invalid BI3 Mainnet address." }, 400);
      if (limitValue !== null && !/^(?:[1-9]\d?|100)$/u.test(limitValue)) {
        return json({ error: "Invalid page size." }, 400);
      }
      if (offsetValue !== null &&
        (!/^(0|[1-9]\d{0,6})$/u.test(offsetValue) || Number(offsetValue) > 1_000_000)) {
        return json({ error: "Invalid history cursor." }, 400);
      }
      const limit = limitValue === null ? 50 : Number(limitValue);
      const offset = offsetValue === null ? 0 : Number(offsetValue);
      const normalizedAddress = address.startsWith("bi3") || address.startsWith("BI3")
        ? address.toLowerCase()
        : address;
      const result = await cachedExplorerValue(`address:${normalizedAddress}:${limit}:${offset}`, async () =>
        indexedExplorer.address(normalizedAddress, limit, offset));
      return json(result, 200, "private, no-store");
    }
    if (type === "mempool" && [...query.keys()].every((key) => key === "type")) {
      return json(await cachedExplorerValue("mempool", async () => indexedExplorer.mempool()));
    }
    if (type === "stats" && [...query.keys()].every((key) => key === "type" || key === "days")) {
      const daysValue = query.get("days");
      if (daysValue !== null && !/^(?:[1-9]\d?|365)$/u.test(daysValue)) {
        return json({ error: "Invalid statistics window." }, 400);
      }
      const days = daysValue === null ? 30 : Number(daysValue);
      return json(await cachedExplorerValue(`stats:${days}`, async () => indexedExplorer.stats(days)));
    }
    if (type === "mining-rewards" && [...query.keys()].every((key) => key === "type" || key === "days")) {
      const daysValue = query.get("days");
      if (daysValue !== null && !/^(?:[1-9]\d?|365)$/u.test(daysValue)) {
        return json({ error: "Invalid statistics window." }, 400);
      }
      const days = daysValue === null ? 30 : Number(daysValue);
      return json(await cachedExplorerValue(`mining-rewards:${days}`, async () =>
        indexedExplorer.miningRewards(days)));
    }
    return json({ error: "Unsupported explorer query." }, 400);
  } catch (error) {
    if (error instanceof Error && error.message === "transaction-not-found-recently") {
      return json({ error: "Transaction not found in the bounded recent-block window." }, 404);
    }
    if (error instanceof Error && error.message === "block-not-found") {
      return json({ error: "Block not found." }, 404);
    }
    return json({ error: "Explorer data is temporarily unavailable." }, 503);
  } finally {
    activeRequests -= 1;
  }
}

export function POST() {
  return json({ error: "Only GET requests are supported." }, 405);
}
