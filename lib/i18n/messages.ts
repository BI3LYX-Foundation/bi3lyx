import type { Locale } from "@/lib/i18n/routing";
import { HOME_TRANSLATIONS } from "@/lib/i18n/home-catalog";
import { EDITORIAL_UI_TRANSLATIONS } from "@/lib/i18n/editorial-ui-catalog";
import { DOC_TRANSLATIONS } from "@/lib/i18n/docs-catalog";
import { DOC_BODY_TRANSLATIONS } from "@/lib/i18n/docs-body-catalog";
import { NEWS_TRANSLATIONS } from "@/lib/i18n/news-catalog";
import { PRODUCT_TRANSLATIONS } from "@/lib/i18n/product-catalog";
import { RESOURCE_TRANSLATIONS } from "@/lib/i18n/resource-catalog";
import { SHARED_TRANSLATIONS } from "@/lib/i18n/shared-catalog";
import { HOME_EXTENSION_TRANSLATIONS } from "@/lib/i18n/home-extension-catalog";
import { SHARED_EXTENSION_TRANSLATIONS } from "@/lib/i18n/shared-extension-catalog";
import { EXPLORER_MINING_TRANSLATIONS } from "@/lib/i18n/explorer-mining-catalog";

type Translation = Partial<Record<Locale, string>>;

const translations: Record<string, Translation> = {
  ...HOME_TRANSLATIONS,
  ...EDITORIAL_UI_TRANSLATIONS,
  ...DOC_TRANSLATIONS,
  ...DOC_BODY_TRANSLATIONS,
  ...NEWS_TRANSLATIONS,
  ...PRODUCT_TRANSLATIONS,
  ...RESOURCE_TRANSLATIONS,
  ...SHARED_TRANSLATIONS,
  ...EXPLORER_MINING_TRANSLATIONS,
  "English": { en: "English", fr: "English", ar: "الإنجليزية", "zh-CN": "英语", ru: "английский", fa: "انگلیسی", es: "inglés" },
  "Français": { en: "French", fr: "Français", ar: "الفرنسية", "zh-CN": "法语", ru: "французский", fa: "فرانسوی", es: "francés" },
  "العربية": { en: "Arabic", fr: "العربية", ar: "العربية", "zh-CN": "阿拉伯语", ru: "арабский", fa: "عربی", es: "árabe" },
  "Choose language": { en: "Choose language", fr: "Choisir la langue", ar: "اختر اللغة", "zh-CN": "选择语言", ru: "Выберите язык", fa: "انتخاب زبان", es: "Elegir idioma" },
  "BI3LYX — Home": {
    en: "BI3LYX — Home",
    fr: "BI3LYX — Accueil",
    ar: "BI3LYX — الرئيسية",
    "zh-CN": "BI3LYX — 首页",
    ru: "BI3LYX — Главная",
    fa: "BI3LYX — صفحهٔ اصلی",
    es: "BI3LYX — Inicio",
  },
  "Blockchain & Wallet": {
    en: "Blockchain & Wallet",
    fr: "Blockchain & Wallet",
    ar: "سلسلة الكتل والمحفظة",
    "zh-CN": "区块链与钱包",
    ru: "Блокчейн и кошелёк",
    fa: "بلاک‌چین و کیف پول",
    es: "Blockchain y Wallet",
  },
  "Navigation principale": {
    en: "Primary navigation",
    fr: "Navigation principale",
    ar: "التنقل الرئيسي",
    "zh-CN": "主导航",
    ru: "Основная навигация",
    fa: "پیمایش اصلی",
    es: "Navegación principal",
  },
  "Navigation mobile": {
    en: "Mobile navigation",
    fr: "Navigation mobile",
    ar: "التنقل على الهاتف",
    "zh-CN": "移动导航",
    ru: "Мобильная навигация",
    fa: "پیمایش موبایل",
    es: "Navegación móvil",
  },
  "Écosystème": { en: "Ecosystem", fr: "Écosystème", ar: "النظام البيئي", "zh-CN": "生态系统", ru: "Экосистема", fa: "زیست‌بوم", es: "Ecosistema" },
  "Ressources": { en: "Resources", fr: "Ressources", ar: "الموارد", "zh-CN": "资源", ru: "Ресурсы", fa: "منابع", es: "Recursos" },
  "État des services": { en: "Service status", fr: "État des services", ar: "حالة الخدمات", "zh-CN": "服务状态", ru: "Статус сервисов", fa: "وضعیت سرویس‌ها", es: "Estado de los servicios" },
  "Site officiel": { en: "Official website", fr: "Site officiel", ar: "الموقع الرسمي", "zh-CN": "官方网站", ru: "Официальный сайт", fa: "وب‌سایت رسمی", es: "Sitio oficial" },
  "Explorateur public": { en: "Public explorer", fr: "Explorateur public", ar: "المستكشف العام", "zh-CN": "公共浏览器", ru: "Публичный обозреватель", fa: "کاوشگر عمومی", es: "Explorador público" },
  "Wallet BI3LYX": { en: "BI3LYX Wallet", fr: "Wallet BI3LYX", ar: "محفظة BI3LYX", "zh-CN": "BI3LYX Wallet", ru: "Кошелёк BI3LYX", fa: "کیف پول BI3LYX", es: "Wallet BI3LYX" },
  "Nœud BI3LYX": { en: "BI3LYX node", fr: "Nœud BI3LYX", ar: "عقدة BI3LYX", "zh-CN": "BI3LYX 节点", ru: "Узел BI3LYX", fa: "گره BI3LYX", es: "Nodo BI3LYX" },
  "En ligne": { en: "Online", fr: "En ligne", ar: "متصل", "zh-CN": "在线", ru: "В сети", fa: "برخط", es: "En línea" },
  "En préparation": { en: "In preparation", fr: "En préparation", ar: "قيد الإعداد", "zh-CN": "准备中", ru: "В подготовке", fa: "در حال آماده‌سازی", es: "En preparación" },
  "En validation": { en: "Under validation", fr: "En validation", ar: "قيد التحقق", "zh-CN": "验证中", ru: "На проверке", fa: "در حال بررسی", es: "En validación" },
  "Préversion Debian disponible": { en: "Debian preview available", fr: "Préversion Debian disponible", ar: "إصدار Debian التجريبي متاح", "zh-CN": "Debian 预览版可用", ru: "Доступна предварительная версия Debian", fa: "پیش‌نمایش Debian در دسترس است", es: "Versión preliminar de Debian disponible" },
  "Préversion Debian 13 amd64 signée; les versions Windows et Android restent en validation.": {
    en: "Signed Debian 13 amd64 preview; Windows and Android releases remain under validation.",
    fr: "Préversion Debian 13 amd64 signée; les versions Windows et Android restent en validation.",
    ar: "إصدار Debian 13 amd64 تجريبي موقع؛ ولا تزال إصدارات Windows وAndroid قيد التحقق.",
    "zh-CN": "Debian 13 amd64 签名预览版；Windows 和 Android 版本仍在验证中。",
    ru: "Подписанная предварительная версия для Debian 13 amd64; версии для Windows и Android проходят проверку.",
    fa: "پیش‌نمایش امضاشدهٔ Debian 13 amd64؛ نسخه‌های Windows و Android همچنان در حال بررسی هستند.",
    es: "Versión preliminar firmada para Debian 13 amd64; las versiones para Windows y Android siguen en validación."
  },
  "Explorateur": { en: "Explorer", fr: "Explorateur", ar: "المستكشف", "zh-CN": "浏览器", ru: "Обозреватель", fa: "کاوشگر", es: "Explorador" },
  "Réseau": { en: "Network", fr: "Réseau", ar: "الشبكة", "zh-CN": "网络", ru: "Сеть", fa: "شبکه", es: "Red" },
  "Actualités": { en: "News", fr: "Actualités", ar: "الأخبار", "zh-CN": "新闻", ru: "Новости", fa: "اخبار", es: "Noticias" },
  "Téléchargements": { en: "Downloads", fr: "Téléchargements", ar: "التنزيلات", "zh-CN": "下载", ru: "Загрузки", fa: "دریافت‌ها", es: "Descargas" },
  "API développeur": { en: "Developer API", fr: "API développeur", ar: "واجهة المطورين", "zh-CN": "开发者 API", ru: "API для разработчиков", fa: "API توسعه‌دهندگان", es: "API para desarrolladores" },
  "Site officiel de l'écosystème BI3LYX. Une vitrine indépendante du réseau, dédiée à la monnaie BI3, à sa blockchain et à son portefeuille.": {
    en: "The official BI3LYX ecosystem website. An independent showcase for the BI3 currency, its blockchain, and its wallet.",
    fr: "Site officiel de l'écosystème BI3LYX. Une vitrine indépendante du réseau, dédiée à la monnaie BI3, à sa blockchain et à son portefeuille.",
    ar: "الموقع الرسمي لنظام BI3LYX البيئي. واجهة مستقلة للتعريف بعملة BI3 وسلسلة الكتل والمحفظة.",
    "zh-CN": "BI3LYX 生态系统官方网站。独立介绍 BI3 货币、其区块链及钱包。",
    ru: "Официальный сайт экосистемы BI3LYX. Независимый ресурс о валюте BI3, её блокчейне и кошельке.",
    fa: "وب‌سایت رسمی زیست‌بوم BI3LYX؛ مرجعی مستقل برای معرفی ارز BI3، بلاک‌چین و کیف پول آن.",
    es: "Sitio web oficial del ecosistema BI3LYX. Un espacio independiente dedicado a la moneda BI3, su blockchain y su Wallet.",
  },
  "Site consultable": { en: "Website online", fr: "Site consultable", ar: "الموقع متاح", "zh-CN": "网站可访问", ru: "Сайт доступен", fa: "وب‌سایت در دسترس است", es: "Sitio web accesible" },
  "Explorateur en préparation": {
    en: "Explorer in preparation",
    fr: "Explorateur en préparation",
    ar: "المستكشف قيد الإعداد",
    "zh-CN": "浏览器准备中",
    ru: "Обозреватель готовится",
    fa: "کاوشگر در حال آماده‌سازی است",
    es: "Explorador en preparación",
  },
  "Aucun wallet, aucune clé privée et aucune phrase de récupération ne sont hébergés sur ce site. Ne partagez jamais votre phrase de récupération, même avec un service prétendant être officiel.": {
    en: "This site does not host a wallet, private keys, or recovery phrases. Never share your recovery phrase, even with a service claiming to be official.",
    fr: "Aucun wallet, aucune clé privée et aucune phrase de récupération ne sont hébergés sur ce site. Ne partagez jamais votre phrase de récupération, même avec un service prétendant être officiel.",
    ar: "لا يستضيف هذا الموقع محفظة أو مفاتيح خاصة أو عبارة استرداد. لا تشارك عبارة الاسترداد مطلقًا، حتى مع خدمة تدّعي أنها رسمية.",
    "zh-CN": "本网站不托管钱包、私钥或助记词。切勿向任何人透露助记词，即使对方声称是官方服务。",
    ru: "На этом сайте не размещаются кошельки, закрытые ключи или фразы восстановления. Никогда не сообщайте свою фразу восстановления, даже службе, выдающей себя за официальную.",
    fa: "این وب‌سایت میزبان کیف پول، کلید خصوصی یا عبارت بازیابی نیست. عبارت بازیابی خود را هرگز با کسی به اشتراک نگذارید، حتی با سرویسی که ادعای رسمی بودن دارد.",
    es: "Este sitio no aloja wallets, claves privadas ni frases de recuperación. Nunca compartas tu frase de recuperación, ni siquiera con un servicio que afirme ser oficial.",
  },
  "Sécurité du wallet": { en: "Wallet security", fr: "Sécurité du wallet", ar: "أمان المحفظة", "zh-CN": "钱包安全", ru: "Безопасность кошелька", fa: "امنیت کیف پول", es: "Seguridad del Wallet" },
  "Phase de préparation": {
    en: "Preparation phase",
    fr: "Phase de préparation",
    ar: "مرحلة الإعداد",
    "zh-CN": "准备阶段",
    ru: "Этап подготовки",
    fa: "مرحلهٔ آماده‌سازی",
    es: "Fase de preparación",
  },
  "Aucun binaire présenté comme stable sans validation.": {
    en: "No binary is presented as stable before validation.",
    fr: "Aucun binaire présenté comme stable sans validation.",
    ar: "لن يُعرض أي ملف تنفيذي على أنه مستقر قبل التحقق منه.",
    "zh-CN": "未经验证，不会将任何可执行文件标示为稳定版。",
    ru: "Ни один исполняемый файл не будет представлен как стабильный до проверки.",
    fa: "هیچ فایل اجرایی پیش از تأیید، پایدار معرفی نمی‌شود.",
    es: "No se presentará ningún archivo binario como estable sin validación.",
  },
  "BI3LYX — Site officiel de l'écosystème BI3": {
    en: "BI3LYX — Official BI3 Ecosystem Website",
    fr: "BI3LYX — Site officiel de l'écosystème BI3",
    ar: "BI3LYX — الموقع الرسمي لنظام BI3 البيئي",
    "zh-CN": "BI3LYX — BI3 生态系统官方网站",
    ru: "BI3LYX — официальный сайт экосистемы BI3",
    fa: "BI3LYX — وب‌سایت رسمی زیست‌بوم BI3",
    es: "BI3LYX — Sitio web oficial del ecosistema BI3",
  },
  "Site officiel de l'écosystème BI3": {
    en: "Official BI3 ecosystem website",
    fr: "Site officiel de l'écosystème BI3",
    ar: "الموقع الرسمي لنظام BI3 البيئي",
    "zh-CN": "BI3 生态系统官方网站",
    ru: "Официальный сайт экосистемы BI3",
    fa: "وب‌سایت رسمی زیست‌بوم BI3",
    es: "Sitio web oficial del ecosistema BI3",
  },
  "Découvrez BI3LYX : la monnaie BI3, sa blockchain, le wallet officiel, l'explorateur public et la documentation. Un site indépendant du réseau, sans donnée simulée.": {
    en: "Discover BI3LYX: the BI3 currency, its blockchain, the official wallet, public explorer, and documentation. An independent website with no simulated data.",
    fr: "Découvrez BI3LYX : la monnaie BI3, sa blockchain, le wallet officiel, l'explorateur public et la documentation. Un site indépendant du réseau, sans donnée simulée.",
    ar: "اكتشف BI3LYX: عملة BI3 وسلسلة الكتل والمحفظة الرسمية والمستكشف العام والتوثيق. موقع مستقل لا يعرض بيانات محاكاة.",
    "zh-CN": "了解 BI3LYX：BI3 货币、其区块链、官方钱包、公共浏览器和文档。这是一个独立于网络且不使用模拟数据的网站。",
    ru: "Узнайте о BI3LYX: валюте BI3, её блокчейне, официальном кошельке, публичном обозревателе и документации. Независимый сайт без смоделированных данных.",
    fa: "با BI3LYX آشنا شوید: ارز BI3، بلاک‌چین، کیف پول رسمی، کاوشگر عمومی و مستندات. وب‌سایتی مستقل از شبکه و بدون دادهٔ شبیه‌سازی‌شده.",
    es: "Descubre BI3LYX: la moneda BI3, su blockchain, el Wallet oficial, el explorador público y la documentación. Un sitio independiente de la red, sin datos simulados.",
  },
  "Actualités BI3LYX": {
    en: "BI3LYX News",
    fr: "Actualités BI3LYX",
    ar: "أخبار BI3LYX",
    "zh-CN": "BI3LYX 新闻",
    ru: "Новости BI3LYX",
    fa: "اخبار BI3LYX",
    es: "Noticias de BI3LYX",
  },
  "SEO keywords": {
    en: "BI3LYX, BI3, blockchain, cryptocurrency, wallet, explorer, peer-to-peer network",
    fr: "BI3LYX, BI3, blockchain, cryptomonnaie, wallet, explorateur, réseau pair-à-pair",
    ar: "BI3LYX, BI3, سلسلة الكتل, عملة رقمية, محفظة, مستكشف, شبكة نظير إلى نظير",
    "zh-CN": "BI3LYX, BI3, 区块链, 加密货币, 钱包, 浏览器, 点对点网络",
    ru: "BI3LYX, BI3, блокчейн, криптовалюта, кошелёк, обозреватель, одноранговая сеть",
    fa: "BI3LYX, BI3, بلاک‌چین, رمزارز, کیف پول, کاوشگر, شبکهٔ همتا‌به‌همتا",
    es: "BI3LYX, BI3, blockchain, criptomoneda, Wallet, explorador, red entre pares",
  },
  "©": { en: "©", fr: "©", ar: "©", "zh-CN": "©", ru: "©", fa: "©", es: "©" },
  "All rights reserved.": {
    en: "All rights reserved.",
    fr: "Tous droits réservés.",
    ar: "جميع الحقوق محفوظة.",
    "zh-CN": "保留所有权利。",
    ru: "Все права защищены.",
    fa: "کلیهٔ حقوق محفوظ است.",
    es: "Todos los derechos reservados.",
  },
  "BI3LYX — official website": {
    en: "BI3LYX — official website",
    fr: "BI3LYX — site officiel",
    ar: "BI3LYX — الموقع الرسمي",
    "zh-CN": "BI3LYX — 官方网站",
    ru: "BI3LYX — официальный сайт",
    fa: "BI3LYX — وب‌سایت رسمی",
    es: "BI3LYX — sitio oficial",
  },
  "Skip to main content": {
    en: "Skip to main content",
    fr: "Aller au contenu principal",
    ar: "انتقل إلى المحتوى الرئيسي",
    "zh-CN": "跳转到主要内容",
    ru: "Перейти к основному содержимому",
    fa: "رفتن به محتوای اصلی",
    es: "Ir al contenido principal",
  },
  "Home": { en: "Home", fr: "Accueil", ar: "الرئيسية", "zh-CN": "首页", ru: "Главная", fa: "صفحهٔ اصلی", es: "Inicio" },
  "Blockchain": { en: "Blockchain", fr: "Blockchain", ar: "سلسلة الكتل", "zh-CN": "区块链", ru: "Блокчейн", fa: "بلاک‌چین", es: "Blockchain" },
  "Wallet": { en: "Wallet", fr: "Wallet", ar: "المحفظة", "zh-CN": "钱包", ru: "Кошелёк", fa: "کیف پول", es: "Wallet" },
  "Explorer": { en: "Explorer", fr: "Explorateur", ar: "المستكشف", "zh-CN": "浏览器", ru: "Обозреватель", fa: "کاوشگر", es: "Explorador" },
  "Ecosystem": { en: "Ecosystem", fr: "Écosystème", ar: "النظام البيئي", "zh-CN": "生态系统", ru: "Экосистема", fa: "زیست‌بوم", es: "Ecosistema" },
  "Resources": { en: "Resources", fr: "Ressources", ar: "الموارد", "zh-CN": "资源", ru: "Ресурсы", fa: "منابع", es: "Recursos" },
  "Download Wallet": {
    en: "Download Wallet",
    fr: "Télécharger Wallet",
    ar: "تنزيل المحفظة",
    "zh-CN": "下载 Wallet",
    ru: "Скачать кошелёк",
    fa: "دریافت کیف پول",
    es: "Descargar Wallet",
  },
  "Close menu": { en: "Close menu", fr: "Fermer le menu", ar: "إغلاق القائمة", "zh-CN": "关闭菜单", ru: "Закрыть меню", fa: "بستن منو", es: "Cerrar menú" },
  "Open menu": { en: "Open menu", fr: "Ouvrir le menu", ar: "فتح القائمة", "zh-CN": "打开菜单", ru: "Открыть меню", fa: "باز کردن منو", es: "Abrir menú" },
  "News": { en: "News", fr: "Actualités", ar: "الأخبار", "zh-CN": "新闻", ru: "Новости", fa: "اخبار", es: "Noticias" },
  "Network": { en: "Network", fr: "Réseau", ar: "الشبكة", "zh-CN": "网络", ru: "Сеть", fa: "شبکه", es: "Red" },
  "Documentation": { en: "Documentation", fr: "Documentation", ar: "التوثيق", "zh-CN": "文档", ru: "Документация", fa: "مستندات", es: "Documentación" },
  "Downloads": { en: "Downloads", fr: "Téléchargements", ar: "التنزيلات", "zh-CN": "下载", ru: "Загрузки", fa: "دریافت‌ها", es: "Descargas" },
};

for (const catalog of [
  HOME_EXTENSION_TRANSLATIONS,
  SHARED_EXTENSION_TRANSLATIONS,
]) {
  for (const [source, localized] of Object.entries(catalog)) {
    translations[source] = { ...translations[source], ...localized };
  }
}

export function tx(locale: Locale, source: string): string {
  const translation = translations[source]?.[locale];
  if (translation !== undefined) return translation;
  if (locale === "fr") return source;
  return source;
}

export function hasTranslation(locale: Locale, source: string): boolean {
  return locale === "fr" || translations[source]?.[locale] !== undefined;
}
