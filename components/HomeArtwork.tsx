import type { SVGProps } from "react";
import { tx } from "@/lib/i18n/messages";
import type { Locale } from "@/lib/i18n/routing";

type ActionArtProps = SVGProps<SVGSVGElement> & {
  kind: "explorer" | "wallet" | "developers";
};

export function HomeProductShowcase({ locale }: { locale: Locale }) {
  return (
    <figure className="product-showcase">
      <svg
        className="product-showcase__art"
        viewBox="0 0 860 520"
        role="img"
        aria-labelledby="product-showcase-title product-showcase-description"
      >
        <title id="product-showcase-title">{tx(locale, "Aperçu illustratif de BI3LYX Wallet")}</title>
        <desc id="product-showcase-description">
          {tx(
            locale,
            "Un ordinateur portable et un téléphone affichent l'interface du wallet. Aucun compte n'est connecté et aucune donnée de solde ou transaction n'est affichée.",
          )}
        </desc>
        <defs>
          <linearGradient id="showcase-glow" x1="140" y1="25" x2="700" y2="500" gradientUnits="userSpaceOnUse">
            <stop stopColor="#0d806a" stopOpacity=".5" />
            <stop offset="1" stopColor="#00302b" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="showcase-screen" x1="274" y1="156" x2="636" y2="331" gradientUnits="userSpaceOnUse">
            <stop stopColor="#087f68" />
            <stop offset="1" stopColor="#00483d" />
          </linearGradient>
          <linearGradient id="showcase-base" x1="355" y1="436" x2="355" y2="478" gradientUnits="userSpaceOnUse">
            <stop stopColor="#f4f7f4" />
            <stop offset=".45" stopColor="#9aaca7" />
            <stop offset="1" stopColor="#50635e" />
          </linearGradient>
          <linearGradient id="showcase-coin" x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#ffe17a" />
            <stop offset=".54" stopColor="#f1b431" />
            <stop offset="1" stopColor="#ce7e08" />
          </linearGradient>
        </defs>
        <ellipse cx="432" cy="471" rx="385" ry="31" fill="#001b18" opacity=".42" />
        <path d="M75 366c132-123 214-15 328-72 135-68 195-199 374-154v250H75Z" fill="url(#showcase-glow)" />

        <g className="product-showcase__laptop" transform="translate(0 36) scale(1 .95)">
          <rect x="83" y="21" width="620" height="424" rx="25" fill="#071315" stroke="#aab8b6" strokeWidth="5" />
          <rect x="97" y="37" width="592" height="388" rx="12" fill="#f3f6f5" />
          <path d="M97 49a12 12 0 0 1 12-12h568a12 12 0 0 1 12 12v27H97V49Z" fill="#202c30" />
          <circle cx="116" cy="58" r="4" fill="#f2bc3d" />
          <circle cx="130" cy="58" r="4" fill="#61716f" />
          <circle cx="144" cy="58" r="4" fill="#61716f" />
          <text x="392" y="62" fill="#f2f6f5" fontSize="12" textAnchor="middle" fontWeight="600">{tx(locale, "BI3LYX Wallet")}</text>

          <path d="M97 76h143v349H97z" fill="#063a34" />
          <path d="m120 103 13-7 13 7v15l-13 8-13-8v-15Z" fill="url(#showcase-coin)" />
          <text x="154" y="111" fill="#fff" fontSize="12" fontWeight="700">BI3LYX</text>
          <text x="154" y="125" fill="#b9d1c9" fontSize="9">Wallet</text>
          <rect x="109" y="145" width="118" height="32" rx="8" fill="#087f68" />
          <path d="M122 161h10m-5-5v10" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" />
          <text x="142" y="165" fill="#fff" fontSize="10" fontWeight="600">{tx(locale, "Accueil")}</text>
          <path d="m124 193 8 8-8 8m10-2h10" stroke="#d4e4df" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <text x="153" y="204" fill="#e1ece8" fontSize="10">{tx(locale, "Envoyer")}</text>
          <path d="M132 221v15m0 0-5-5m5 5 5-5" stroke="#d4e4df" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <text x="153" y="234" fill="#e1ece8" fontSize="10">{tx(locale, "Recevoir")}</text>
          <path d="M123 255h18m-18 6h18m-18 6h18" stroke="#d4e4df" strokeWidth="1.5" strokeLinecap="round" />
          <text x="153" y="264" fill="#e1ece8" fontSize="10">{tx(locale, "Transactions")}</text>
          <path d="M132 289v14m-6-7 6-7 6 7" stroke="#d4e4df" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <text x="153" y="299" fill="#e1ece8" fontSize="10">{tx(locale, "Sécurité")}</text>
          <path d="M132 325a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 4v5m0 3v.2" stroke="#d4e4df" strokeWidth="1.5" strokeLinecap="round" />
          <text x="153" y="337" fill="#e1ece8" fontSize="10">{tx(locale, "Paramètres")}</text>

          <text x="263" y="107" fill="#102622" fontSize="17" fontWeight="700">{tx(locale, "Bienvenue sur BI3LYX Wallet")}</text>
          <text x="263" y="126" fill="#5b706b" fontSize="10">{tx(locale, "Aperçu de l'interface · compte non connecté")}</text>
          <rect x="263" y="143" width="397" height="132" rx="16" fill="url(#showcase-screen)" />
          <path d="M263 244c79-28 122 1 192-18 73-20 119-52 205-22v71H263v-31Z" fill="#2ab99b" opacity=".2" />
          <text x="284" y="172" fill="#d7f0e8" fontSize="11" fontWeight="600">{tx(locale, "Solde total")}</text>
          <text x="284" y="209" fill="#fff" fontSize="25" fontWeight="700">— BI3</text>
          <text x="284" y="231" fill="#c6e1d8" fontSize="10">{tx(locale, "Aucune donnée de wallet connectée")}</text>
          <circle cx="610" cy="198" r="36" fill="#082c29" stroke="#eabd4c" strokeWidth="3" />
          <circle cx="610" cy="198" r="28" fill="url(#showcase-coin)" />
          <path d="M604 178h9c6 0 9 3 9 7 0 3-2 5-5 6 4 1 6 3 6 7 0 5-4 8-10 8h-14l5-6h10c2 0 3-1 3-2s-1-2-3-2h-9l5-5h7c2 0 3-1 3-2s-1-2-3-2h-8l-5-6Z" fill="#613d00" />
          <rect x="263" y="287" width="91" height="61" rx="11" fill="#087f68" />
          <path d="m301 331 17-17m-17 0h17v17" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <text x="309" y="341" fill="#fff" fontSize="9" textAnchor="middle" fontWeight="600">{tx(locale, "Envoyer")}</text>
          <rect x="363" y="287" width="91" height="61" rx="11" fill="#d8eee6" />
          <path d="M408 307v17m0 0-7-7m7 7 7-7" stroke="#087f68" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <text x="408" y="341" fill="#063a34" fontSize="9" textAnchor="middle" fontWeight="600">{tx(locale, "Recevoir")}</text>
          <rect x="463" y="287" width="91" height="61" rx="11" fill="#d8eee6" />
          <path d="M485 310h27m-6-6 6 6-6 6m6 11h-27m6-6-6 6 6 6" stroke="#087f68" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <text x="508" y="341" fill="#063a34" fontSize="9" textAnchor="middle" fontWeight="600">{tx(locale, "Échanger")}</text>
          <rect x="563" y="287" width="97" height="61" rx="11" fill="#d8eee6" />
          <path d="M592 306h8v8h-8zm12 0h8v8h-8zm-12 12h8v8h-8zm12 0h8v8h-8z" stroke="#087f68" strokeWidth="1.7" />
          <text x="612" y="341" fill="#063a34" fontSize="9" textAnchor="middle" fontWeight="600">{tx(locale, "Scanner")}</text>
          <rect x="263" y="361" width="397" height="49" rx="10" fill="#fff" />
          <text x="279" y="382" fill="#102622" fontSize="11" fontWeight="700">{tx(locale, "Activité récente")}</text>
          <text x="279" y="398" fill="#72857f" fontSize="9">{tx(locale, "Aucune transaction à afficher")}</text>

          <path d="M49 446h688l50 26c4 2 2 9-5 9H11c-8 0-9-6-3-9l41-26Z" fill="url(#showcase-base)" stroke="#849590" strokeWidth="2" />
          <path d="M346 449h96l-8 12h-80l-8-12Z" fill="#788985" />
        </g>

        <g className="product-showcase__phone" transform="translate(-94 -28) scale(1.15)">
          <rect x="628" y="112" width="202" height="377" rx="31" fill="#080f11" stroke="#8d9b98" strokeWidth="4" />
          <rect x="638" y="126" width="182" height="349" rx="21" fill="#f3f7f5" />
          <path d="M638 147a21 21 0 0 1 21-21h140a21 21 0 0 1 21 21v31H638v-31Z" fill="#073b35" />
          <rect x="694" y="132" width="78" height="7" rx="3.5" fill="#061916" />
          <path d="M653 160h13m-13-4 6 4-6 4" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="m700 151 8-5 8 5v10l-8 5-8-5v-10Z" fill="url(#showcase-coin)" />
          <text x="723" y="155" fill="#fff" fontSize="9" fontWeight="700">BI3LYX</text>
          <text x="723" y="166" fill="#c4d9d2" fontSize="7">{tx(locale, "Wallet")}</text>
          <rect x="649" y="189" width="160" height="119" rx="14" fill="url(#showcase-screen)" />
          <path d="M649 284c46-18 78 2 160-35v59H649v-24Z" fill="#2ab99b" opacity=".23" />
          <text x="663" y="213" fill="#d7f0e8" fontSize="9" fontWeight="600">{tx(locale, "Solde total")}</text>
          <text x="663" y="240" fill="#fff" fontSize="19" fontWeight="700">— BI3</text>
          <text x="663" y="258" fill="#c6e1d8" fontSize="8">{tx(locale, "Wallet non connecté")}</text>
          <circle cx="784" cy="235" r="17" fill="url(#showcase-coin)" />
          <path d="M781 225h5c4 0 5 2 5 4 0 2-1 3-3 4 2 1 4 2 4 4 0 3-2 5-6 5h-8l3-4h5c1 0 2 0 2-1s-1-1-2-1h-5l3-3h4c1 0 2 0 2-1s-1-1-2-1h-4l-3-4Z" fill="#613d00" />
          <rect x="649" y="317" width="76" height="46" rx="9" fill="#087f68" />
          <path d="m681 350 13-13m-13 0h13v13" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <text x="687" y="357" fill="#fff" fontSize="8" textAnchor="middle" fontWeight="600">{tx(locale, "Envoyer")}</text>
          <rect x="733" y="317" width="76" height="46" rx="9" fill="#d8eee6" />
          <path d="M771 330v14m0 0-5-5m5 5 5-5" stroke="#087f68" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <text x="771" y="357" fill="#063a34" fontSize="8" textAnchor="middle" fontWeight="600">{tx(locale, "Recevoir")}</text>
          <text x="653" y="385" fill="#102622" fontSize="9" fontWeight="700">{tx(locale, "Activité récente")}</text>
          <path d="M650 393h158" stroke="#dfe7e3" />
          <text x="653" y="409" fill="#72857f" fontSize="8">{tx(locale, "Aucune transaction affichée")}</text>
          <path d="M650 419h158" stroke="#dfe7e3" />
          <text x="653" y="436" fill="#72857f" fontSize="8">{tx(locale, "Aucun compte connecté")}</text>
          <path d="M660 457h12m18 0h12m18 0h12m18 0h12m18 0h12" stroke="#087f68" strokeWidth="2.5" strokeLinecap="round" />
        </g>
      </svg>
    </figure>
  );
}

export function HomeActionArt({ kind, ...props }: ActionArtProps) {
  if (kind === "explorer") {
    return (
      <svg viewBox="0 0 210 150" fill="none" aria-hidden="true" {...props}>
        <path d="m105 19 39 22v45l-39 23-39-23V41l39-22Z" stroke="currentColor" strokeWidth="4" />
        <path d="m105 42 20 12v23l-20 12-20-12V54l20-12Z" stroke="currentColor" strokeWidth="4" />
        <path d="M66 86 31 107v31l35-21m39-16 39 22v31l-39-23m0-60v47" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
        <path d="m31 107 38 22 36-21 39 22 34-20m-147 28 37 22 37-21 39 23 35-20" stroke="currentColor" strokeWidth="3" opacity=".55" />
        <circle cx="105" cy="64" r="4" fill="#f3c653" />
      </svg>
    );
  }

  if (kind === "wallet") {
    return (
      <svg viewBox="0 0 210 150" fill="none" aria-hidden="true" {...props}>
        <rect x="79" y="17" width="104" height="68" rx="6" stroke="currentColor" strokeWidth="4" />
        <path d="M67 93h129l10 12H57l10-12Z" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
        <path d="M92 68c14-8 22-4 35-11 13-7 23-16 44-12" stroke="currentColor" strokeWidth="3" opacity=".7" />
        <rect x="26" y="75" width="72" height="54" rx="5" stroke="currentColor" strokeWidth="4" />
        <path d="M44 139h36m-18-10v10m45-27h10v14h-10zm15 0h10v14h-10zm-15 20h10v9h-10z" stroke="currentColor" strokeWidth="3" />
        <rect x="133" y="99" width="36" height="56" rx="8" stroke="currentColor" strokeWidth="4" />
        <path d="M144 108h14m-7 38v.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 210 150" fill="none" aria-hidden="true" {...props}>
      <rect x="26" y="27" width="157" height="100" rx="10" stroke="currentColor" strokeWidth="4" />
      <path d="M27 48h155" stroke="currentColor" strokeWidth="4" />
      <circle cx="42" cy="38" r="3" fill="#f3c653" />
      <circle cx="53" cy="38" r="3" fill="currentColor" />
      <circle cx="64" cy="38" r="3" fill="currentColor" />
      <path d="m65 70-15 12 15 12m34-24 15 12-15 12m-5-30-14 36" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M139 70h24m-24 13h31m-31 13h20" stroke="currentColor" strokeWidth="3" strokeLinecap="round" opacity=".62" />
      <path d="M48 143h113" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
