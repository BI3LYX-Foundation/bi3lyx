import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  DEFAULT_LOCALE,
  isLocale,
  localizedPath,
  LOCALE_COOKIE,
} from "@/lib/i18n/routing";

export default async function IndexPage() {
  const cookieStore = await cookies();
  const savedLocale = cookieStore.get(LOCALE_COOKIE)?.value;
  const locale = savedLocale && isLocale(savedLocale) ? savedLocale : DEFAULT_LOCALE;

  redirect(localizedPath(locale, "/"));
}
