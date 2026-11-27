import { NextResponse } from "next/server";
import { stat } from "node:fs/promises";
import path from "node:path";
import { cachedExplorerValue, getExplorerHealth, takeExplorerRequest } from "@/lib/explorer-runtime";
import { isLocale, type Locale } from "@/lib/i18n/routing";
import { tx } from "@/lib/i18n/messages";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PACKAGE_FILES = {
  wallet: "bi3lyx-wallet-1.0.0-amd64.deb",
  miner: "bi3lyx-miner_0.1.0~preview2_amd64.deb",
} as const;

async function publishedFile(name: string): Promise<boolean> {
  try {
    const file = await stat(path.join(process.cwd(), "public", "downloads", name));
    return file.isFile() && file.size > 0;
  } catch {
    return false;
  }
}

export async function GET(request?: Request) {
  const requestedLocale = request
    ? new URL(request.url).searchParams.get("locale")
    : null;
  if (requestedLocale !== null && !isLocale(requestedLocale)) {
    return NextResponse.json({ error: "Unsupported locale" }, { status: 400 });
  }
  const locale: Locale = requestedLocale === null ? "en" : requestedLocale;
  const clientAddress = request?.headers.get("x-real-ip");
  const clientKey = clientAddress && /^[\da-f:.]{1,64}$/iu.test(clientAddress)
    ? `status:${clientAddress}`
    : "status:unknown";
  if (!takeExplorerRequest(clientKey)) {
    return NextResponse.json(
      { error: "Rate limit exceeded; retry shortly." },
      { status: 429, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } },
    );
  }

  const [explorer, walletAvailable, minerAvailable] = await Promise.all([
    cachedExplorerValue("status-health", () => getExplorerHealth()),
    publishedFile(PACKAGE_FILES.wallet),
    publishedFile(PACKAGE_FILES.miner),
  ]);
  const packageAvailability = {
    wallet: { available: walletAvailable, version: "1.0.0", status: walletAvailable ? "available" : "suspended" },
    miner: { available: minerAvailable, version: "0.1.0~preview2" },
  };
  const anyPackageAvailable = walletAvailable || minerAvailable;

  return NextResponse.json(
    {
      site: "bi3lyx-website",
      status: "operational",
      explorer: {
        status: explorer.connected ? "connected" : "disconnected",
        apiConnected: explorer.connected,
        ...(explorer.connected
          ? {
              height: explorer.height,
              bestBlockHash: explorer.bestBlockHash,
              peerCount: explorer.peerCount,
            }
          : {}),
        message: explorer.connected
          ? tx(locale, "Explorer connected")
          : tx(locale, "Explorer temporarily unavailable"),
      },
      downloads: {
        status: anyPackageAvailable ? "available" : "unavailable",
        available: anyPackageAvailable,
        packages: packageAvailability,
        message: anyPackageAvailable
          ? tx(locale, "The signed BI3LYX wallet release 1.0.0 is available; the signed Debian miner preview is also available.")
          : tx(locale, "No Debian package is currently published."),
      },
      generatedAt: new Date().toISOString(),
    },
    {
      headers: {
        "Cache-Control": "public, max-age=5, stale-while-revalidate=5",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
