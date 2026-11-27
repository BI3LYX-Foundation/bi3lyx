import type { Locale } from "@/lib/i18n/routing";
import { tx } from "@/lib/i18n/messages";

export type CalloutTone = "info" | "warning" | "pending";

export type ContentBlock =
  | { type: "paragraph"; text: string }
  | { type: "heading"; text: string }
  | { type: "list"; items: string[]; ordered?: boolean }
  | { type: "callout"; tone: CalloutTone; title: string; text: string }
  | { type: "steps"; items: Array<{ title: string; text: string }> }
  | {
      type: "definitions";
      items: Array<{ term: string; description: string }>;
    }
  | {
      type: "link-list";
      items: Array<{ label: string; href: string; description?: string }>;
    };

export type DocSection = {
  id: string;
  title: string;
  blocks: ContentBlock[];
};

export type DocumentationPage = {
  slug: string;
  title: string;
  shortTitle: string;
  description: string;
  category: "Découvrir" | "Exploiter" | "Développer";
  order: number;
  updated: string;
  lead: string;
  sections: DocSection[];
};

export function localizeContentBlocks(
  locale: Locale,
  blocks: ContentBlock[],
): ContentBlock[] {
  return blocks.map((block) => {
    switch (block.type) {
      case "paragraph":
      case "heading":
        return { ...block, text: tx(locale, block.text) };
      case "list":
        return { ...block, items: block.items.map((item) => tx(locale, item)) };
      case "callout":
        return {
          ...block,
          title: tx(locale, block.title),
          text: tx(locale, block.text),
        };
      case "steps":
        return {
          ...block,
          items: block.items.map((item) => ({
            title: tx(locale, item.title),
            text: tx(locale, item.text),
          })),
        };
      case "definitions":
        return {
          ...block,
          items: block.items.map((item) => ({
            term: tx(locale, item.term),
            description: tx(locale, item.description),
          })),
        };
      case "link-list":
        return {
          ...block,
          items: block.items.map((item) => ({
            ...item,
            label: tx(locale, item.label),
            description: item.description ? tx(locale, item.description) : undefined,
          })),
        };
    }
  });
}

export function slugifyHeading(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export function formatFrenchDate(isoDate: string): string {
  return formatDate(isoDate, "fr");
}

export function formatDate(isoDate: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${isoDate}T12:00:00Z`));
}

