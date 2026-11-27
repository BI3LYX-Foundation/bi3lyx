import { ImageResponse } from "next/og";

export const alt = "BI3LYX — Official BI3 ecosystem website";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          width: "100%",
          height: "100%",
          background:
            "linear-gradient(135deg, #082C29 0%, #0A3A34 58%, #0D4A41 100%)",
          color: "#F5F7F4",
          padding: "64px 72px",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            position: "absolute",
            right: "-120px",
            top: "-120px",
            width: "620px",
            height: "620px",
            borderRadius: "9999px",
            border: "1px solid rgba(165,230,212,0.24)",
            display: "flex",
          }}
        />
        <div
          style={{
            position: "absolute",
            right: "10px",
            top: "10px",
            width: "360px",
            height: "360px",
            borderRadius: "9999px",
            border: "1px dashed rgba(201,166,107,0.36)",
            display: "flex",
          }}
        />
        <div
          style={{
            position: "absolute",
            right: "190px",
            top: "190px",
            width: "2px",
            height: "2px",
            borderRadius: "9999px",
            background: "#A5E6D4",
            boxShadow: "0 0 60px 18px rgba(8,127,104,0.5)",
            display: "flex",
          }}
        />

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: "100%",
            position: "relative",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
            <div
              style={{
                width: "64px",
                height: "64px",
                borderRadius: "18px",
                background: "#087F68",
                border: "1px solid rgba(165,230,212,0.62)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "26px",
                fontWeight: 700,
                color: "#A5E6D4",
              }}
            >
              B3
            </div>
            <div
              style={{
                display: "flex",
                letterSpacing: "3px",
                fontSize: "18px",
                color: "#A5E6D4",
              }}
            >
              OFFICIAL WEBSITE · BI3 ECOSYSTEM
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div
              style={{
                display: "flex",
                fontSize: "118px",
                fontWeight: 700,
                letterSpacing: "-2px",
                lineHeight: 1,
              }}
            >
              BI<span style={{ color: "#A5E6D4" }}>3</span>LYX
            </div>
            <div
              style={{
                display: "flex",
                fontSize: "30px",
                color: "#D3E2DD",
                marginTop: "24px",
                maxWidth: "820px",
                lineHeight: 1.35,
              }}
            >
              BI3 currency, blockchain, wallet, and official documentation.
            </div>
          </div>

          <div style={{ display: "flex", gap: "16px", alignItems: "center" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                background: "rgba(245,247,244,0.07)",
                border: "1px solid rgba(165,230,212,0.28)",
                borderRadius: "9999px",
                padding: "10px 18px",
                fontSize: "17px",
                color: "#D3E2DD",
              }}
            >
              <div
                style={{
                  width: "8px",
                  height: "8px",
                  borderRadius: "9999px",
                  background: "#A5E6D4",
                  display: "flex",
                }}
              />
              Website online
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                background: "rgba(201,166,107,0.10)",
                border: "1px solid rgba(201,166,107,0.48)",
                borderRadius: "9999px",
                padding: "10px 18px",
                fontSize: "17px",
                color: "#EFE3CA",
              }}
            >
              <div
                style={{
                  width: "8px",
                  height: "8px",
                  borderRadius: "9999px",
                  background: "#C9A66B",
                  display: "flex",
                }}
              />
              Explorer in preparation
            </div>
            <div
              style={{
                display: "flex",
                marginLeft: "auto",
                fontSize: "18px",
                color: "#A5E6D4",
                letterSpacing: "2px",
              }}
            >
              BI3LYX.COM
            </div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
