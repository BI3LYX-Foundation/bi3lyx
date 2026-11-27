import { Callout } from "@/components/Callout";
import { Icon } from "@/components/Icon";
import { LocaleLink as Link } from "@/components/LocaleLink";
import type { ContentBlock } from "@/lib/content";
import { slugifyHeading } from "@/lib/content";
import { tx } from "@/lib/i18n/messages";
import type { Locale } from "@/lib/i18n/routing";

export function ContentBlocks({
  blocks,
  locale,
}: {
  blocks: ContentBlock[];
  locale: Locale;
}) {
  return (
    <div className="prose">
      {blocks.map((block, index) => {
        const key = `${block.type}-${index}`;

        switch (block.type) {
          case "paragraph":
            return <p key={key}>{tx(locale, block.text)}</p>;
          case "heading":
            return (
              <h3 key={key} id={slugifyHeading(block.text)}>
                {tx(locale, block.text)}
              </h3>
            );
          case "list": {
            const ListTag = block.ordered ? "ol" : "ul";
            return (
              <ListTag key={key} className={block.ordered ? "list-ordered" : "list-check"}>
                {block.items.map((item) => (
                  <li key={item}>{tx(locale, item)}</li>
                ))}
              </ListTag>
            );
          }
          case "callout":
            return (
              <Callout key={key} tone={block.tone} title={tx(locale, block.title)}>
                {tx(locale, block.text)}
              </Callout>
            );
          case "steps":
            return (
              <ol key={key} className="step-list">
                {block.items.map((item) => (
                  <li key={item.title}>
                    <span className="step-list__marker" aria-hidden="true">
                      <Icon name="check" size={14} />
                    </span>
                    <div>
                      <p className="step-list__title">{tx(locale, item.title)}</p>
                      <p className="step-list__text">{tx(locale, item.text)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            );
          case "definitions":
            return (
              <dl key={key} className="definition-list">
                {block.items.map((item) => (
                  <div key={item.term} className="definition-list__item">
                    <dt>{tx(locale, item.term)}</dt>
                    <dd>{tx(locale, item.description)}</dd>
                  </div>
                ))}
              </dl>
            );
          case "link-list":
            return (
              <nav key={key} className="link-list" aria-label={tx(locale, "Liens associés")}>
                {block.items.map((item) => (
                  <Link key={item.href} href={item.href} className="link-list__item">
                    <span>
                      <span className="link-list__label">{tx(locale, item.label)}</span>
                      {item.description ? (
                        <span className="link-list__description">{tx(locale, item.description)}</span>
                      ) : null}
                    </span>
                    <Icon name="arrow" size={18} />
                  </Link>
                ))}
              </nav>
            );
          default:
            return null;
        }
      })}
    </div>
  );
}
