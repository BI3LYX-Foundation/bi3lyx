import { isLocale } from "@/lib/i18n/routing";
import { tx } from "@/lib/i18n/messages";
import { SITE } from "@/lib/site";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ locale: string }> },
) {
  const { locale } = await params;
  if (!isLocale(locale)) return new Response("Not found", { status: 404 });

  return Response.json({
    name: tx(locale, SITE.title),
    short_name: SITE.name,
    description: tx(locale, SITE.description),
    start_url: `/${locale}/`,
    display: "standalone",
    background_color: "#F5F7F4",
    theme_color: "#082C29",
    lang: locale,
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  });
}
