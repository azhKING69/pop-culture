import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "pop-culture",
    short_name: "pop-culture",
    description: "Personal movie & series tracker",
    start_url: "/",
    display: "standalone",
    background_color: "#eae1c9",
    theme_color: "#eae1c9",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
