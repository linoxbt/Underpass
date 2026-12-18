import type { MetadataRoute } from "next";

export const dynamic = "force-static";

/** Lets the app be added to a phone's Home Screen, which iOS needs before it delivers push. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Underpass",
    short_name: "Underpass",
    description: "Private bridge between BNB Chain and shielded Zcash.",
    start_url: "/app/bridge",
    scope: "/",
    display: "standalone",
    background_color: "#0a0a0b",
    theme_color: "#0a0a0b",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
