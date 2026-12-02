import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Gista",
    short_name: "Gista",
    description: "Every Post Starts a Conversation.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "portrait",
    background_color: "#9C2BFF",
    theme_color: "#9C2BFF",
    categories: ["social", "communication"],
    icons: [
      { src: "/gista-icon.PNG", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/gista-icon.PNG", sizes: "512x512", type: "image/png", purpose: "maskable" }
    ]
  };
}
