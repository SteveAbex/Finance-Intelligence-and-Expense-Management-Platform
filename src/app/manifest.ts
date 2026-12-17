import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/home",
    name: "Finance Intelligence",
    short_name: "Finance",
    description: "Understand where your money goes, find leakages and reach your financial goals.",
    start_url: "/home",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f7f8fa",
    theme_color: "#0f766e",
    categories: ["finance", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Add a transaction", short_name: "Add", url: "/transactions/new", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Add while offline", short_name: "Offline entry", url: "/offline" },
    ],
  };
}
