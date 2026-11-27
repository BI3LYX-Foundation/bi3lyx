import { tx } from "@/lib/i18n/messages";
import type { Locale } from "@/lib/i18n/routing";

export function NetworkDiagram({ locale }: { locale: Locale }) {
  return (
    <figure className="network-map">
      <svg
        viewBox="0 0 760 340"
        role="img"
        aria-labelledby="network-map-title network-map-desc"
        className="network-map__svg"
      >
        <title id="network-map-title">
          {tx(locale, "Schéma conceptuel d'un réseau pair-à-pair")}
        </title>
        <desc id="network-map-desc">
          {tx(
            locale,
            "Des nœuds interconnectés échangent des données sans serveur central. Ce schéma est générique et ne représente pas la topologie réelle de BI3LYX.",
          )}
        </desc>

        <defs>
          <linearGradient id="mapPanel" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#F5F7F4" />
            <stop offset="100%" stopColor="#EAF4EF" />
          </linearGradient>
        </defs>

        <rect width="760" height="340" rx="24" fill="url(#mapPanel)" />
        <g stroke="#C9DED6" strokeDasharray="3 7">
          <path d="M380 170 160 84M380 170 604 84M380 170 128 252M380 170 636 252M380 170 380 54M380 170 380 292M160 84 604 84M128 252 636 252M160 84 128 252M604 84 636 252" />
        </g>

        <g fill="#FFFFFF" stroke="#0D4A41" strokeWidth="1.4">
          <circle cx="160" cy="84" r="36" />
          <circle cx="604" cy="84" r="36" />
          <circle cx="128" cy="252" r="36" />
          <circle cx="636" cy="252" r="36" />
          <circle cx="380" cy="54" r="24" />
          <circle cx="380" cy="292" r="24" />
        </g>

        <g fill="#082C29" fontSize="12" fontFamily="Inter, sans-serif" textAnchor="middle">
          <text x="160" y="81">{tx(locale, "Nœud")}</text>
          <text x="160" y="96">{tx(locale, "pair")}</text>
          <text x="604" y="81">{tx(locale, "Nœud")}</text>
          <text x="604" y="96">{tx(locale, "pair")}</text>
          <text x="128" y="249">{tx(locale, "Nœud")}</text>
          <text x="128" y="264">{tx(locale, "pair")}</text>
          <text x="636" y="249">{tx(locale, "Nœud")}</text>
          <text x="636" y="264">{tx(locale, "pair")}</text>
          <text x="380" y="58" fontSize="10">{tx(locale, "Pair")}</text>
          <text x="380" y="296" fontSize="10">{tx(locale, "Pair")}</text>
        </g>

        <g>
          <circle cx="380" cy="170" r="62" fill="#082C29" />
          <circle cx="380" cy="170" r="74" fill="none" stroke="#A5E6D4" strokeDasharray="2 6" />
          <text
            x="380"
            y="164"
            textAnchor="middle"
            fill="#A5E6D4"
            fontSize="15"
            fontWeight="600"
            fontFamily="Inter, sans-serif"
          >
            {tx(locale, "Réseau")}
          </text>
          <text
            x="380"
            y="184"
            textAnchor="middle"
            fill="#F5F7F4"
            fontSize="13"
            fontFamily="Inter, sans-serif"
          >
            {tx(locale, "pair-à-pair")}
          </text>
        </g>

        <g fill="#087F68">
          <circle cx="270" cy="127" r="3.5" />
          <circle cx="490" cy="127" r="3.5" />
          <circle cx="270" cy="214" r="3.5" />
          <circle cx="490" cy="214" r="3.5" fill="#C9A66B" />
        </g>
      </svg>
      <figcaption>
        {tx(
          locale,
          "Schéma générique du principe pair-à-pair; il ne représente pas la topologie Mainnet réelle. Les paramètres réseau sont documentés séparément et vérifiés dans Core.",
        )}
      </figcaption>
    </figure>
  );
}
