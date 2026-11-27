import type { MetadataRoute } from "next";
import { tx } from "@/lib/i18n/messages";
import { SITE } from "@/lib/site";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: tx("en", SITE.title),
    short_name: SITE.name,
    description: tx("en", SITE.description),
    start_url: "/en/",
    display: "standalone",
    background_color: "#F5F7F4",
    theme_color: "#082C29",
    lang: "en",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
