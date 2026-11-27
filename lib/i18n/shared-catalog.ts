import type { Locale } from "@/lib/i18n/routing";

type Translation = Partial<Record<Locale, string>>;

export const SHARED_TRANSLATIONS: Record<string, Translation> = {
  "Accueil": { en: "Home", fr: "Accueil", ar: "الرئيسية" },
  "Fil d'Ariane": { en: "Breadcrumb", fr: "Fil d'Ariane", ar: "مسار التنقل" },
  "Liens associés": { en: "Related links", fr: "Liens associés", ar: "روابط ذات صلة" },
  "BI3LYX Wallet": { en: "BI3LYX Wallet", fr: "BI3LYX Wallet", ar: "محفظة BI3LYX" },
  "Wallet": { en: "Wallet", fr: "Wallet", ar: "المحفظة" },
  "Aperçu illustratif de BI3LYX Wallet": {
    en: "Illustrative preview of the BI3LYX Wallet",
    fr: "Aperçu illustratif de BI3LYX Wallet",
    ar: "معاينة توضيحية لمحفظة BI3LYX",
  },
  "Un ordinateur portable et un téléphone affichent l'interface du wallet. Aucun compte n'est connecté et aucune donnée de solde ou transaction n'est affichée.": {
    en: "A laptop and a phone show the wallet interface. No account is connected, and no balance or transaction data is displayed.",
    fr: "Un ordinateur portable et un téléphone affichent l'interface du wallet. Aucun compte n'est connecté et aucune donnée de solde ou transaction n'est affichée.",
    ar: "يعرض حاسوب محمول وهاتف واجهة المحفظة. لا يوجد حساب متصل ولا تُعرض بيانات رصيد أو معاملات.",
  },
  "Envoyer": { en: "Send", fr: "Envoyer", ar: "إرسال" },
  "Recevoir": { en: "Receive", fr: "Recevoir", ar: "استلام" },
  "Transactions": { en: "Transactions", fr: "Transactions", ar: "المعاملات" },
  "Sécurité": { en: "Security", fr: "Sécurité", ar: "الأمان" },
  "Paramètres": { en: "Settings", fr: "Paramètres", ar: "الإعدادات" },
  "Bienvenue sur BI3LYX Wallet": {
    en: "Welcome to BI3LYX Wallet",
    fr: "Bienvenue sur BI3LYX Wallet",
    ar: "مرحبًا بك في محفظة BI3LYX",
  },
  "Aperçu de l'interface · compte non connecté": {
    en: "Interface preview · no account connected",
    fr: "Aperçu de l'interface · compte non connecté",
    ar: "معاينة الواجهة · لا يوجد حساب متصل",
  },
  "Solde total": { en: "Total balance", fr: "Solde total", ar: "إجمالي الرصيد" },
  "Aucune donnée de wallet connectée": {
    en: "No wallet data connected",
    fr: "Aucune donnée de wallet connectée",
    ar: "لا توجد بيانات محفظة متصلة",
  },
  "Échanger": { en: "Swap", fr: "Échanger", ar: "مبادلة" },
  "Scanner": { en: "Scan", fr: "Scanner", ar: "مسح" },
  "Activité récente": { en: "Recent activity", fr: "Activité récente", ar: "النشاط الأخير" },
  "Aucune transaction à afficher": {
    en: "No transactions to display",
    fr: "Aucune transaction à afficher",
    ar: "لا توجد معاملات لعرضها",
  },
  "Wallet non connecté": {
    en: "Wallet not connected",
    fr: "Wallet non connecté",
    ar: "المحفظة غير متصلة",
  },
  "Aucune transaction affichée": {
    en: "No transactions shown",
    fr: "Aucune transaction affichée",
    ar: "لا توجد معاملات معروضة",
  },
  "Aucun compte connecté": {
    en: "No account connected",
    fr: "Aucun compte connecté",
    ar: "لا يوجد حساب متصل",
  },
  "Illustration de sauvegarde d'une phrase de récupération": {
    en: "Illustration of a recovery phrase backup",
    fr: "Illustration de sauvegarde d'une phrase de récupération",
    ar: "رسم توضيحي لنسخة احتياطية لعبارة الاسترداد",
  },
  "RECOVERY / OFFLINE": {
    en: "RECOVERY / OFFLINE",
    fr: "RÉCUPÉRATION / HORS LIGNE",
    ar: "الاسترداد / دون اتصال",
  },
  "Local": { en: "Local", fr: "Local", ar: "محلي" },
  "Aucune phrase réelle n'est affichée. Ne saisissez jamais la vôtre sur un site web.": {
    en: "No real recovery phrase is shown. Never enter yours on a website.",
    fr: "Aucune phrase réelle n'est affichée. Ne saisissez jamais la vôtre sur un site web.",
    ar: "لا تظهر هنا عبارة استرداد حقيقية. لا تُدخل عبارتك في أي موقع.",
  },
  "Schéma conceptuel d'un réseau pair-à-pair": {
    en: "Conceptual diagram of a peer-to-peer network",
    fr: "Schéma conceptuel d'un réseau pair-à-pair",
    ar: "مخطط توضيحي لشبكة نظير إلى نظير",
  },
  "Des nœuds interconnectés échangent des données sans serveur central. Ce schéma est générique et ne représente pas la topologie réelle de BI3LYX.": {
    en: "Connected nodes exchange data without a central server. This generic diagram does not represent BI3LYX's actual topology.",
    fr: "Des nœuds interconnectés échangent des données sans serveur central. Ce schéma est générique et ne représente pas la topologie réelle de BI3LYX.",
    ar: "تتبادل العقد المترابطة البيانات دون خادم مركزي. هذا المخطط عام ولا يمثل البنية الفعلية لشبكة BI3LYX.",
  },
  "Nœud": { en: "Node", fr: "Nœud", ar: "عقدة" },
  "pair": { en: "peer", fr: "pair", ar: "نظير" },
  "Pair": { en: "Peer", fr: "Pair", ar: "نظير" },
  "Réseau": { en: "Network", fr: "Réseau", ar: "الشبكة" },
  "pair-à-pair": { en: "peer-to-peer", fr: "pair-à-pair", ar: "نظير إلى نظير" },
  "Schéma conceptuel générique. La topologie, les ports et les paramètres du réseau BI3LYX seront publiés avec la documentation technique officielle.": {
    en: "Generic conceptual diagram. BI3LYX topology, ports, and network parameters will be published with the official technical documentation.",
    fr: "Schéma conceptuel générique. La topologie, les ports et les paramètres du réseau BI3LYX seront publiés avec la documentation technique officielle.",
    ar: "مخطط توضيحي عام. ستُنشر بنية BI3LYX والمنافذ ومعلمات الشبكة ضمن التوثيق التقني الرسمي.",
  },
  "L'API publique en lecture seule n'est pas encore connectée. Aucune donnée de blockchain n'est affichée.": {
    en: "The read-only public API is not connected yet. No blockchain data is displayed.",
    fr: "L'API publique en lecture seule n'est pas encore connectée. Aucune donnée de blockchain n'est affichée.",
    ar: "لم يتم ربط واجهة API العامة للقراءة فقط بعد. لا تُعرض أي بيانات لسلسلة الكتل.",
  },
  "Blocs": { en: "Blocks", fr: "Blocs", ar: "الكتل" },
  "Hauteur ou identifiant de bloc": {
    en: "Block height or identifier",
    fr: "Hauteur ou identifiant de bloc",
    ar: "ارتفاع الكتلة أو معرّفها",
  },
  "Saisir une hauteur ou un identifiant": {
    en: "Enter a height or identifier",
    fr: "Saisir une hauteur ou un identifiant",
    ar: "أدخل الارتفاع أو المعرّف",
  },
  "La recherche par bloc sera activée avec l'API publique.": {
    en: "Block search will be available when the public API is connected.",
    fr: "La recherche par bloc sera activée avec l'API publique.",
    ar: "سيُتاح البحث عن الكتل عند ربط واجهة API العامة.",
  },
  "Identifiant de transaction": {
    en: "Transaction identifier",
    fr: "Identifiant de transaction",
    ar: "معرّف المعاملة",
  },
  "Saisir un identifiant de transaction": {
    en: "Enter a transaction identifier",
    fr: "Saisir un identifiant de transaction",
    ar: "أدخل معرّف المعاملة",
  },
  "La recherche de transaction sera activée avec l'API publique.": {
    en: "Transaction search will be available when the public API is connected.",
    fr: "La recherche de transaction sera activée avec l'API publique.",
    ar: "سيُتاح البحث عن المعاملات عند ربط واجهة API العامة.",
  },
  "Adresses": { en: "Addresses", fr: "Adresses", ar: "العناوين" },
  "Adresse publique": { en: "Public address", fr: "Adresse publique", ar: "عنوان عام" },
  "Saisir une adresse publique": {
    en: "Enter a public address",
    fr: "Saisir une adresse publique",
    ar: "أدخل عنوانًا عامًا",
  },
  "Seules les adresses publiques seront consultables. Aucune donnée de wallet privé.": {
    en: "Only public addresses will be searchable. No private wallet data.",
    fr: "Seules les adresses publiques seront consultables. Aucune donnée de wallet privé.",
    ar: "سيقتصر البحث على العناوين العامة. لا تُعرض بيانات محفظة خاصة.",
  },
  "Hauteur de chaîne": { en: "Chain height", fr: "Hauteur de chaîne", ar: "ارتفاع السلسلة" },
  "Saisir une hauteur": { en: "Enter a height", fr: "Saisir une hauteur", ar: "أدخل الارتفاع" },
  "La hauteur de chaîne sera publiée lorsque l'API sera connectée.": {
    en: "Chain height will be published when the API is connected.",
    fr: "La hauteur de chaîne sera publiée lorsque l'API sera connectée.",
    ar: "سيُنشر ارتفاع السلسلة عند ربط واجهة API.",
  },
  "Saisissez une valeur à rechercher. Aucun résultat ne peut être affiché sans requête.": {
    en: "Enter a value to search. Results cannot be shown without a query.",
    fr: "Saisissez une valeur à rechercher. Aucun résultat ne peut être affiché sans requête.",
    ar: "أدخل قيمة للبحث. لا يمكن عرض نتائج دون استعلام.",
  },
  "La valeur saisie n'est pas valide : elle ne doit pas contenir d'espace et rester sous 160 caractères.": {
    en: "The value is invalid: it must contain no spaces and be fewer than 160 characters.",
    fr: "La valeur saisie n'est pas valide : elle ne doit pas contenir d'espace et rester sous 160 caractères.",
    ar: "القيمة غير صالحة: يجب ألا تحتوي على مسافات وألا تتجاوز 160 حرفًا.",
  },
  "Search “{value}” is unavailable. {message}": {
    en: "Search for “{value}” is unavailable. {message}",
    fr: "Recherche « {value} » indisponible. {message}",
    ar: "البحث عن «{value}» غير متاح. {message}",
  },
  "RECHERCHE PUBLIQUE": {
    en: "PUBLIC SEARCH",
    fr: "RECHERCHE PUBLIQUE",
    ar: "بحث عام",
  },
  "Consulter la blockchain": {
    en: "Browse the blockchain",
    fr: "Consulter la blockchain",
    ar: "استعرض سلسلة الكتل",
  },
  "API non connectée": { en: "API not connected", fr: "API non connectée", ar: "واجهة API غير متصلة" },
  "Type de recherche": { en: "Search type", fr: "Type de recherche", ar: "نوع البحث" },
  "Rechercher": { en: "Search", fr: "Rechercher", ar: "بحث" },
  "Aucune donnée de blockchain n'est affichée.": {
    en: "No blockchain data is displayed.",
    fr: "Aucune donnée de blockchain n'est affichée.",
    ar: "لا تُعرض أي بيانات لسلسلة الكتل.",
  },
  "L'interface est fonctionnelle, mais l'API publique en lecture seule n'est pas encore connectée. Aucune valeur de démonstration n'est utilisée.": {
    en: "The interface is ready, but the read-only public API is not connected yet. No demo values are used.",
    fr: "L'interface est fonctionnelle, mais l'API publique en lecture seule n'est pas encore connectée. Aucune valeur de démonstration n'est utilisée.",
    ar: "الواجهة جاهزة، لكن واجهة API العامة للقراءة فقط غير متصلة بعد. لا تُستخدم أي قيم تجريبية.",
  },
  "Aucune recherche n'est transmise à un nœud. Aucun identifiant de wallet n'est collecté.": {
    en: "Searches are not sent to a node. No wallet identifier is collected.",
    fr: "Aucune recherche n'est transmise à un nœud. Aucun identifiant de wallet n'est collecté.",
    ar: "لا تُرسل عمليات البحث إلى أي عقدة. ولا يُجمع أي معرّف للمحفظة.",
  },
};
