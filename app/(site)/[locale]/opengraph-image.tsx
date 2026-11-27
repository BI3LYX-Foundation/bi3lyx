import { ImageResponse } from "next/og";
import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/routing";
import { tx } from "@/lib/i18n/messages";

export const alt = "BI3LYX — Official ecosystem website";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: localeParam } = await params;
  if (!isLocale(localeParam)) notFound();
  const locale = localeParam;
  const direction = locale === "ar" ? "rtl" : "ltr";

  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          direction,
          justifyContent: "space-between",
          width: "100%",
          height: "100%",
          padding: "64px 72px",
          color: "#F5F7F4",
          background: "linear-gradient(135deg, #082C29 0%, #0A3A34 58%, #0D4A41 100%)",
          fontFamily: "Arial, sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: "64px",
              height: "64px",
              borderRadius: "18px",
              background: "#087F68",
              border: "1px solid rgba(165,230,212,0.62)",
              color: "#A5E6D4",
              fontSize: "26px",
              fontWeight: 700,
            }}
          >
            B3
          </div>
          <div style={{ display: "flex", color: "#A5E6D4", fontSize: "18px", letterSpacing: "3px" }}>
            {tx(locale, "Site officiel")}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: "118px", fontWeight: 700, lineHeight: 1 }}>
            BI3LYX
          </div>
          <div
            style={{
              display: "flex",
              maxWidth: "920px",
              marginTop: "24px",
              color: "#D3E2DD",
              fontSize: "30px",
              lineHeight: 1.35,
            }}
          >
            {tx(locale, "Monnaie BI3, blockchain, wallet et documentation officielle.")}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "16px", fontSize: "18px" }}>
          <div style={{ display: "flex", color: "#A5E6D4" }}>{tx(locale, "Site consultable")}</div>
          <div style={{ display: "flex", color: "#EFE3CA" }}>{tx(locale, "Explorateur Mainnet en lecture seule")}</div>
          <div style={{ display: "flex", marginLeft: "auto", color: "#A5E6D4", letterSpacing: "2px" }}>
            BI3LYX.COM
          </div>
        </div>
      </div>
    ),
    size,
  );
}
