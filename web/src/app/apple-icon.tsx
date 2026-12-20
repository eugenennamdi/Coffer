import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(180deg, #1B1F28 0%, #0B0D11 100%)",
          borderRadius: 40,
          border: "2px solid rgba(255,255,255,0.12)",
        }}
      >
        <svg width="116" height="116" viewBox="0 0 64 64" fill="none">
          <path
            d="M56 22.5V21C56 13.8203 50.1797 8 43 8H21C13.8203 8 8 13.8203 8 21V43C8 50.1797 13.8203 56 21 56H43C50.1797 56 56 50.1797 56 43V41.5C56 40.6716 55.3284 40 54.5 40H47.5C46.6716 40 46 40.6716 46 41.5V42C46 44.2091 44.2091 46 42 46H22C19.7909 46 18 44.2091 18 42V22C18 19.7909 19.7909 18 22 18H42C44.2091 18 46 19.7909 46 22V22.5C46 23.3284 46.6716 24 47.5 24H54.5C55.3284 24 56 23.3284 56 22.5Z"
            fill="#FFFFFF"
          />
          <rect x="25" y="25" width="14" height="14" rx="3.5" fill="#3EC498" />
        </svg>
      </div>
    ),
    { ...size },
  );
}
