import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "WG-Putzplan",
    short_name: "Putzplan",
    description: "Putzplan, Hinweise und Strafkonto für unsere WG",
    start_url: "/",
    display: "standalone",
    background_color: "#fafaf9",
    theme_color: "#1c1917",
    icons: [{ src: "/icon", sizes: "512x512", type: "image/png" }],
  };
}
