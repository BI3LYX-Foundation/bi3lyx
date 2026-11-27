import { describe, expect, it } from "vitest";
import {
  getLocaleFromPathname,
  isLocale,
  localizedPath,
  LOCALES,
  LOCALE_SETTINGS,
  pathWithoutLocale,
} from "@/lib/i18n/routing";
import { tx } from "@/lib/i18n/messages";
import { getLocalizedNewsPosts } from "@/lib/news";

describe("routage multilingue", () => {
  it("reconnaît les locales et les directions", () => {
    expect(LOCALE_SETTINGS.en.direction).toBe("ltr");
    expect(LOCALE_SETTINGS.fr.direction).toBe("ltr");
    expect(LOCALE_SETTINGS["zh-CN"].direction).toBe("ltr");
    expect(LOCALE_SETTINGS.ru.direction).toBe("ltr");
    expect(LOCALE_SETTINGS.fa.direction).toBe("rtl");
    expect(LOCALE_SETTINGS.ar.direction).toBe("rtl");
    expect(LOCALE_SETTINGS.es.direction).toBe("ltr");
    expect(LOCALES).toEqual(["en", "fr", "ar", "zh-CN", "ru", "fa", "es"]);
    expect(isLocale("ar")).toBe(true);
    expect(isLocale("de")).toBe(false);
  });

  it("préserve le chemin, les paramètres et l'ancre lors du changement de langue", () => {
    expect(localizedPath("ar", "/documentation/fonctionnement-reseau?view=full#nodes")).toBe(
      "/ar/documentation/fonctionnement-reseau?view=full#nodes",
    );
    expect(pathWithoutLocale("/fr/documentation/guide", "fr")).toBe(
      "/documentation/guide",
    );
    expect(getLocaleFromPathname("/ar/wallet")).toBe("ar");
    expect(localizedPath("fa", "/documentation/guide?q=1#section")).toBe(
      "/fa/documentation/guide?q=1#section",
    );
  });
});

describe("catalogues linguistiques", () => {
  it("fournit les messages de navigation et de sécurité en anglais et en arabe", () => {
    expect(tx("en", "Documentation")).toBe("Documentation");
    expect(tx("ar", "Documentation")).toBe("التوثيق");
    expect(tx("ar", "Phrase de récupération")).toBe("عبارة الاسترداد");
  });

  it("localise les métadonnées et le contenu de toutes les annonces", () => {
    for (const locale of LOCALES.filter((item) => item !== "fr")) {
      const posts = getLocalizedNewsPosts(locale);
      expect(posts).toHaveLength(3);
      for (const post of posts) {
        expect(post.title).not.toMatch(/^(Le site officiel|Explorateur public|Wallet BI3LYX)/);
        expect(post.body.length).toBeGreaterThan(0);
      }
    }
  });
});
