import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "WG-Putzplan",
    short_name: "Putzplan",
    description: "Putzplan, Hinweise und Strafkonto für unsere WG",
    start_url: "/",
    display: "standalone",
    background_color: "#f5f5f4",
    theme_color: "#0f766e",
    icons: [{ src: "/icon", sizes: "512x512", type: "image/png" }],
  };
}
