import { Icon } from "@/components/Icon";
import { tx } from "@/lib/i18n/messages";
import type { Locale } from "@/lib/i18n/routing";

export function RecoveryPhraseCard({ locale }: { locale: Locale }) {
  return (
    <div
      className="phrase-card"
      aria-label={tx(locale, "Illustration de sauvegarde d'une phrase de récupération")}
    >
      <div className="phrase-card__header">
        <span className="mono">{tx(locale, "RECOVERY / OFFLINE")}</span>
        <span className="phrase-card__lock">
          <Icon name="key" size={16} />
          {tx(locale, "Local")}
        </span>
      </div>
      <div className="phrase-card__grid" aria-hidden="true">
        {Array.from({ length: 12 }).map((_, index) => (
          <span className="phrase-word" key={index}>
            <span className="phrase-word__index">
              {String(index + 1).padStart(2, "0")}
            </span>
            ••••
          </span>
        ))}
      </div>
      <p className="phrase-card__notice">
        <Icon name="shield" size={16} />
        {tx(
          locale,
          "Aucune phrase réelle n'est affichée. Ne saisissez jamais la vôtre sur un site web.",
        )}
      </p>
    </div>
  );
}
