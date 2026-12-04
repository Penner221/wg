import { ImageResponse } from "next/og";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(<Logo px={512} />, size);
}

/** Teal square with a white "WG" — shared with apple-icon. */
export function Logo({ px }: { px: number }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#1c1917",
        color: "white",
        fontSize: px * 0.42,
        fontWeight: 800,
        letterSpacing: -px * 0.02,
      }}
    >
      WG
    </div>
  );
}
