import fs from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const alt = "Lan Project — Community Showcase for Thai Developers";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage() {
  let logoSrc = "";
  try {
    const logoBuf = await fs.readFile(path.join(process.cwd(), "public", "logo.png"));
    logoSrc = `data:image/png;base64,${logoBuf.toString("base64")}`;
  } catch {
    logoSrc = "";
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 76px",
          background: "linear-gradient(135deg, #0b1220 0%, #102a56 55%, #0d4a3e 100%)",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "20px" }}>
          {logoSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoSrc}
              alt="Lan Project"
              width={72}
              height={72}
              style={{ borderRadius: "18px", background: "#ffffff", padding: "8px" }}
            />
          ) : (
            <div
              style={{
                width: "72px",
                height: "72px",
                borderRadius: "18px",
                background: "linear-gradient(135deg, #1a6ef5, #0f9d58)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "36px",
                fontWeight: 700,
              }}
            >
              L
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: "24px", color: "#93c5fd", letterSpacing: "2px", fontWeight: 700 }}>
              LANPROJECTS.COM
            </span>
            <span style={{ fontSize: "18px", color: "#cbd5e1" }}>
              Thai Developer Showcase & Interactive Apps
            </span>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div
            style={{
              fontSize: "74px",
              fontWeight: 800,
              letterSpacing: "-1.5px",
              lineHeight: 1.08,
              display: "flex",
            }}
          >
            Lan Project
          </div>
          <div
            style={{
              fontSize: "30px",
              color: "#dbeafe",
              maxWidth: "880px",
              lineHeight: 1.35,
              display: "flex",
            }}
          >
            Discover, play, and share real apps built by developers for everyday problems.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(255,255,255,0.16)",
            paddingTop: "24px",
            fontSize: "20px",
            color: "#94a3b8",
          }}
        >
          <div style={{ display: "flex", gap: "14px" }}>
            <span
              style={{
                padding: "8px 18px",
                borderRadius: "999px",
                background: "rgba(26, 110, 245, 0.28)",
                color: "#bfdbfe",
                fontWeight: 600,
              }}
            >
              Web Apps
            </span>
            <span
              style={{
                padding: "8px 18px",
                borderRadius: "999px",
                background: "rgba(15, 157, 88, 0.28)",
                color: "#bbf7d0",
                fontWeight: 600,
              }}
            >
              Weekly Minigames
            </span>
            <span
              style={{
                padding: "8px 18px",
                borderRadius: "999px",
                background: "rgba(255, 255, 255, 0.1)",
                color: "#e2e8f0",
                fontWeight: 600,
              }}
            >
              Open Community
            </span>
          </div>
          <span style={{ color: "#e2e8f0", fontWeight: 600 }}>www.lanprojects.com</span>
        </div>
      </div>
    ),
    { ...size },
  );
}
