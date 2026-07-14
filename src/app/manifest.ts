import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Net Worth",
    short_name: "Net Worth",
    description:
      "Track stocks, crypto, real estate and more in one sophisticated dashboard.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    // Transparent icons (purpose "any"); no maskable entry — a maskable icon
    // must fill its safe zone opaquely, which would reintroduce a background.
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
  };
}
