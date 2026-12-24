import type { MetadataRoute } from "next";

export const dynamic = "force-static";

/** Lets the app be added to a phone's Home Screen, which iOS needs before it delivers push. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Underpass",
    short_name: "Underpass",
    description: "Keep BNB earnings as shielded Zcash, unlinked from the wallet that earned them.",
    start_url: "/app/keep",
    scope: "/",
    display: "standalone",
    background_color: "#f3f3f1",
    theme_color: "#f3f3f1",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
