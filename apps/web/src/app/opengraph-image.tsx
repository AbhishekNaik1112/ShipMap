import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const alt = "ShipMap — Applied Software & AI Engineering Roadmap";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#0B0D11",
          color: "#E8ECF4",
          padding: "56px 64px",
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
            <div
              style={{
                width: "56px",
                height: "56px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: "#12161F",
                border: "1px solid #1F2633",
                borderRadius: "8px",
              }}
            >
              <svg
                width="36"
                height="36"
                viewBox="0 0 24 24"
                fill="none"
              >
                <circle
                  cx="5.25"
                  cy="18.25"
                  r="2.1"
                  stroke="#E8ECF4"
                  strokeWidth="1.75"
                />
                <circle
                  cx="11.25"
                  cy="12"
                  r="1.9"
                  stroke="#E8ECF4"
                  strokeWidth="1.75"
                />
                <path
                  d="M7.4 18.25H13.4C15.9 18.25 17.25 16.9 17.25 15.1C17.25 13.3 15.9 12 13.4 12"
                  stroke="#E8ECF4"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M9.35 12H8.6C6.1 12 4.75 10.65 4.75 8.85C4.75 7.05 6.1 5.75 8.6 5.75H14.5"
                  stroke="#E8ECF4"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M12.6 3.9L14.85 5.75L12.6 7.6"
                  stroke="#E8ECF4"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle
                  cx="18.75"
                  cy="5.75"
                  r="2.35"
                  stroke="#2DD4BF"
                  strokeWidth="2"
                />
              </svg>
            </div>
            <span
              style={{
                fontSize: "28px",
                fontWeight: 700,
                letterSpacing: "-0.02em",
              }}
            >
              ShipMap
            </span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "8px 14px",
              backgroundColor: "#12161F",
              border: "1px solid #1F2633",
              borderRadius: "6px",
              fontSize: "16px",
              color: "#2DD4BF",
            }}
          >
            CC BY 4.0 Open Curriculum
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div
            style={{
              fontSize: "52px",
              fontWeight: 700,
              lineHeight: 1.12,
              letterSpacing: "-0.03em",
            }}
          >
            Applied Software &amp; AI Engineering Roadmap
          </div>
          <div
            style={{
              fontSize: "24px",
              lineHeight: 1.4,
              color: "#9AA4B8",
              maxWidth: "960px",
            }}
          >
            AI does not teach on ShipMap. Build 13 real projects across 10
            tracks with vetted human sources, in-browser WASM Focus Studio, and
            FSRS spaced repetition.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid #1F2633",
            paddingTop: "20px",
            fontSize: "18px",
            color: "#8E98AB",
          }}
        >
          <span>SDE · Frontend · Backend · Fullstack · Gen AI · Evals · QA · DevOps</span>
          <span style={{ color: "#2DD4BF" }}>shipmap-theta.vercel.app</span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
