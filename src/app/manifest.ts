import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "CalGym: Calorie & Gym Tracker",
    short_name: "CalGym",
    description:
      "Open-source calorie, macro, and strength/cardio workout tracker PWA.",
    start_url: "/",
    display: "standalone",
    background_color: "#090D16",
    theme_color: "#C2410C",
    orientation: "portrait",
    icons: [
      {
        src: "/icons/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
