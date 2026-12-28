import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Lan Project",
    short_name: "Lan Project",
    description: "space ของ นักพัฒนา และคนทั่วไป",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#2251e8", // ให้หน้าจอเปิดแอปของมือถือเป็นน้ำเงินเดียวกับหน้า splash ของเรา ต่อกันเนียน
    theme_color: "#2251e8",
    lang: "th",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
