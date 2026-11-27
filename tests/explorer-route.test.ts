import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

const runtime = vi.hoisted(() => ({
  explorerService: {
    getOverview: vi.fn(),
    getBlock: vi.fn(),
    findTransaction: vi.fn(),
  },
  indexedExplorer: {
    status: vi.fn(),
    blocks: vi.fn(),
    block: vi.fn(),
    transaction: vi.fn(),
    address: vi.fn(),
    mempool: vi.fn(),
    stats: vi.fn(),
  },
  takeExplorerRequest: vi.fn(() => true),
  cachedExplorerValue: vi.fn((_key: string, load: () => Promise<unknown>) => load()),
}));

vi.mock("@/lib/explorer-runtime", () => runtime);

import { GET, POST } from "@/app/api/explorer/route";

describe("public explorer HTTP boundary", () => {
  it("rejects arbitrary RPC method parameters without calling the Core client", async () => {
    const response = await GET(new NextRequest(
      "http://localhost/api/explorer?type=getblocktemplate&method=submitblock",
    ));

    expect(response.status).toBe(400);
    expect(runtime.explorerService.getOverview).not.toHaveBeenCalled();
    expect(runtime.explorerService.getBlock).not.toHaveBeenCalled();
    expect(runtime.explorerService.findTransaction).not.toHaveBeenCalled();
  });

  it("rejects public POST requests", async () => {
    const response = POST();
    expect(response.status).toBe(405);
    expect(await response.json()).toEqual({ error: "Only GET requests are supported." });
  });

  it("rejects a height above the documented safety bound", async () => {
    const response = await GET(new NextRequest(
      "http://localhost/api/explorer?type=block&height=10000001",
    ));

    expect(response.status).toBe(400);
    expect(runtime.explorerService.getBlock).not.toHaveBeenCalled();
  });

  it("rejects malformed BI3 addresses before querying the persistent index", async () => {
    const response = await GET(new NextRequest(
      "http://localhost/api/explorer?type=address&address=not-a-bi3-address",
    ));

    expect(response.status).toBe(400);
    expect(runtime.indexedExplorer.address).not.toHaveBeenCalled();
  });

  it("uses the indexed address query with bounded pagination", async () => {
    runtime.indexedExplorer.address.mockResolvedValue({ address: "bi31example", history: [] });
    const response = await GET(new NextRequest(
      "http://localhost/api/explorer?type=address&address=bi31qhc4hw432dnyldjf8kqpw200gvm8vr0g2vs89h3&limit=50&offset=0",
    ));

    expect(response.status).toBe(200);
    expect(runtime.indexedExplorer.address).toHaveBeenCalledWith(
      "bi31qhc4hw432dnyldjf8kqpw200gvm8vr0g2vs89h3",
      50,
      0,
    );
  });
});
