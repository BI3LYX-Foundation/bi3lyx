import type { ContentBlock } from "@/lib/content";
import { tx } from "@/lib/i18n/messages";
import type { Locale } from "@/lib/i18n/routing";

export type NewsPost = {
  slug: string;
  title: string;
  excerpt: string;
  date: string;
  tag: string;
  author: string;
  readingTime: string;
  body: ContentBlock[];
};

export const NEWS_POSTS: NewsPost[] = [
  {
    slug: "ouverture-du-site-officiel",
    title: "Le site officiel BI3LYX est en ligne",
    excerpt:
      "La vitrine officielle de l'écosystème BI3LYX ouvre avec une documentation structurée, un état des services transparent et aucune donnée simulée.",
    date: "2026-11-12",
    tag: "Annonce",
    author: "Rédaction BI3LYX",
    readingTime: "3 min",
    body: [
      {
        type: "paragraph",
        text: "Le site officiel BI3LYX est désormais accessible. Il centralise la présentation de la monnaie BI3, de la blockchain, du wallet et du réseau, ainsi que la documentation destinée aux utilisateurs et aux développeurs.",
      },
      {
        type: "paragraph",
        text: "Cette première version est volontairement factuelle. Elle ne publie aucune caractéristique technique non confirmée, aucun statistique de réseau et aucun binaire logiciel. Les sections concernées affichent clairement leur état de préparation.",
      },
      {
        type: "heading",
        text: "Une vitrine indépendante du réseau",
      },
      {
        type: "paragraph",
        text: "Le site est une application autonome. Il reste consultable même lorsqu'aucun nœud BI3LYX n'est joignable. Une future connexion à une API publique en lecture seule permettra d'alimenter l'explorateur sans créer de dépendance au consensus.",
      },
      {
        type: "list",
        items: [
          "Présentation du projet et de la monnaie BI3.",
          "Documentation sur le réseau, le nœud et le wallet.",
          "Explorateur prêt à recevoir une API publique, sans données fictives.",
          "Téléchargements désactivés jusqu'à validation des binaires.",
        ],
      },
      {
        type: "callout",
        tone: "info",
        title: "Une publication progressive",
        text: "Les caractéristiques techniques, les versions logicielles et les canaux officiels seront annoncés au fur et à mesure de leur validation. Aucune date de mise en service n'est annoncée tant qu'elle n'est pas confirmée.",
      },
      {
        type: "link-list",
        items: [
          {
            label: "Découvrir la blockchain",
            href: "/blockchain",
            description: "Architecture, notions de blocs et état des publications.",
          },
          {
            label: "Lire la documentation",
            href: "/documentation",
            description: "Six guides pour comprendre et exploiter l'écosystème.",
          },
        ],
      },
    ],
  },
  {
    slug: "explorateur-public-en-preparation",
    title: "Explorateur Mainnet : blocs et transactions disponibles",
    excerpt:
      "Le bloc 1 Mainnet est actif. L'explorateur affiche les blocs et transactions récents via un relais Core strictement en lecture seule ; les historiques et soldes par adresse ne sont pas disponibles.",
    date: "2026-11-23",
    tag: "Annonce",
    author: "Rédaction BI3LYX",
    readingTime: "2 min",
    body: [
      {
        type: "paragraph",
        text: "Block 1 is active on BI3LYX Mainnet.",
      },
      {
        type: "callout",
        tone: "info",
        title: "Mainnet explorer",
        text: "Open solo CPU mining is permitted for users with a synced local Core node and a public BI3 Mainnet address. Mining starts manually, has no pool, and does not guarantee a reward.",
      },
      {
        type: "heading",
        text: "Read-only Mainnet explorer",
      },
      {
        type: "paragraph",
        text: "The explorer displays live Mainnet blocks and transactions through a read-only RPC. Address history and balances are unavailable without an address index.",
      },
      {
        type: "list",
        items: [
          "Recherche d'une transaction limitée aux cinq blocs les plus récents, incluant la coinbase du bloc 1.",
          "Address history and balances are not available: this node has no address index.",
          "Le navigateur appelle uniquement les routes GET du site. Le serveur lit le cookie RPC local sans jamais l'inclure dans les réponses et ne permet aucune méthode RPC fournie par le client.",
        ],
      },
      {
        type: "link-list",
        items: [
          {
            label: "Ouvrir l'explorateur",
            href: "/explorer",
            description: "État Core en direct, blocs et transactions récents.",
          },
          {
            label: "Téléchargements",
            href: "/telechargements",
            description: "Exact Debian install, verification and miner commands.",
          },
        ],
      },
    ],
  },
  {
    slug: "wallet-validation-avant-diffusion",
    title: "Wallet BI3LYX : la validation avant la diffusion",
    excerpt:
      "Les versions Linux, Windows et Android restent en validation. Aucun binaire ne sera publié sans empreinte vérifiable et procédure de contrôle.",
    date: "2026-11-05",
    tag: "Sécurité",
    author: "Rédaction BI3LYX",
    readingTime: "3 min",
    body: [
      {
        type: "paragraph",
        text: "Le wallet BI3LYX est conçu pour conserver les clés localement sur l'appareil de l'utilisateur. Les versions Linux, Windows et Android sont en cours de validation. En conséquence, aucun téléchargement n'est ouvert sur le site.",
      },
      {
        type: "heading",
        text: "Pourquoi ne rien publier maintenant",
      },
      {
        type: "paragraph",
        text: "Un binaire de portefeuille manipule des clés privées. Sa diffusion exige un niveau de vérification élevé : reproductibilité lorsque possible, analyse des dépendances, tests de restauration, empreintes SHA-256 et signatures détachées. Tant que ces contrôles ne sont pas terminés, aucune version ne doit être présentée comme stable.",
      },
      {
        type: "list",
        items: [
          "Aucun binaire n'est disponible au téléchargement.",
          "Aucune empreinte ni signature n'est publiée à titre provisoire.",
          "Les boutons des pages Wallet et Téléchargements restent désactivés.",
          "Toute application se présentant comme officielle avant publication doit être considérée comme non validée.",
        ],
      },
      {
        type: "callout",
        tone: "warning",
        title: "La phrase de récupération reste confidentielle",
        text: "BI3LYX ne demandera jamais votre phrase de récupération, ni sur ce site, ni par message. Conservez-la hors ligne et ne la saisissez dans aucune interface web.",
      },
      {
        type: "link-list",
        items: [
          {
            label: "Sécurité du wallet",
            href: "/wallet",
            description: "Principes de conservation locale et de sauvegarde.",
          },
          {
            label: "État des téléchargements",
            href: "/telechargements",
            description: "Suivre la disponibilité des versions validées.",
          },
        ],
      },
    ],
  },
];

export function getNewsPost(slug: string): NewsPost | undefined {
  return NEWS_POSTS.find((post) => post.slug === slug);
}

export function getLocalizedNewsPost(
  slug: string,
  locale: Locale,
): NewsPost | undefined {
  const post = getNewsPost(slug);
  if (!post) return undefined;

  const minutes = Number.parseInt(post.readingTime, 10);
  const readingTime =
    locale === "fr"
      ? `${minutes} min`
      : new Intl.NumberFormat(locale).format(minutes);

  return {
    ...post,
    title: tx(locale, post.title),
    excerpt: tx(locale, post.excerpt),
    author: tx(locale, post.author),
    tag: tx(locale, post.tag),
    readingTime,
    body: post.body,
  };
}

export function getLocalizedNewsPosts(locale: Locale): NewsPost[] {
  return NEWS_POSTS.flatMap((post) => {
    const localized = getLocalizedNewsPost(post.slug, locale);
    return localized ? [localized] : [];
  });
}

export function getLatestNews(count = 3, locale: Locale = "fr"): NewsPost[] {
  return getLocalizedNewsPosts(locale)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, count);
}
