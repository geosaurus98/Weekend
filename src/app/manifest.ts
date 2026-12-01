import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Weekend — things to do",
    short_name: "Weekend",
    description: "Personal activity discovery and weekend planning for Christchurch and Canterbury.",
    start_url: "/",
    display: "standalone",
    background_color: "#f6f4ee",
    theme_color: "#166e54",
    orientation: "portrait",
    lang: "en-NZ",
    categories: ["travel", "lifestyle", "sports"],
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
