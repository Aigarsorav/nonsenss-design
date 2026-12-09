// Shared page data for the three kinds of pages: the landing page, the Motorsport side and the
// Print & Install side. Each kind has its own `*.11tydata.js` that calls `pageData(kind)`.
//
// Content files in /content hold every locale (`{ "en": {...}, "et": {...}, "ru": {...} }`,
// Decap's single_file i18n layout); `t` exposes the current language's copy, falling back to
// English per field. Motorsport content lives in content/*.json, Print & Install content in
// content/print/*.json (Eleventy exposes that folder as `print`), the landing page in content/landing.json.

const SECTIONS = ["settings", "header", "hero", "specs", "marquee", "work", "services", "process", "studio", "quote", "footer"];

// Lists that are deliberately shared across languages (edited in the EN column of the CMS,
// with per-language sub-fields inside). Always read from `en`, even if the CMS has left a
// copy under another locale.
const SHARED = {
  settings: ["siteName", "siteUrl", "shareImage"],
  header: ["logoImage", "logoImageDark", "logoDisplay", "logoInFooter", "favicon", "logoSizeDesktop", "logoSizePhone"],
  hero: ["showSpecs", "images", "interval"],
  marquee: ["showSection"],
  work: ["categories", "projects", "showSection"],
  services: ["showSection"],
  process: ["showSection"],
  studio: ["showSection"],
  quote: ["showSection", "directEmail"],
  footer: ["showElsewhere"],
  landing: ["motorsportPhoto", "motorsportLogo", "printPhoto", "printLogo"],
};

// Sections with a "Show this section" toggle (shared across languages, on unless switched off).
// `show` says which are visible; `hiddenAnchors` lists the #links that must not be rendered.
const TOGGLED = ["marquee", "work", "services", "process", "studio", "quote"];

export const locales = [
  { code: "en", label: "EN", name: "English" },
  { code: "et", label: "ET", name: "Eesti", },
  { code: "ru", label: "RU", name: "Русский" },
];

// URL of a page: the landing page lives at /, /et/, /ru/; each side under its own folder.
const FOLDERS = { landing: "", motorsport: "motorsport/", print: "print-install/" };
export const pageUrl = (kind, code) => `/${code === "en" ? "" : code + "/"}${FOLDERS[kind]}`;

const isObject = (v) => v && typeof v === "object" && !Array.isArray(v);
const sourceOf = (data, kind) => (kind === "print" ? data.print || {} : data);
const isOn = (data, kind, key, field) => (sourceOf(data, kind)[key]?.en || {})[field] !== false;

export function merge(base, over) {
  if (over === undefined || over === null || over === "") return base;
  if (Array.isArray(over)) {
    if (!Array.isArray(base)) return over;
    return over.map((item, i) => merge(base[i], item));
  }
  if (isObject(over)) {
    const out = { ...(isObject(base) ? base : {}) };
    for (const [k, v] of Object.entries(over)) out[k] = merge(out[k], v);
    return out;
  }
  return over;
}

// One content file for one language, with the shared fields always taken from English.
function localized(file = {}, code, shared = []) {
  const en = file.en || {};
  const out = merge(en, file[code]);
  for (const key of shared) out[key] = en[key];
  return out;
}

export function buildT(data, kind) {
  const code = data.locale.code;
  const out = {};
  if (kind === "landing") {
    // The landing page borrows the brand name, address and share image from Site settings and the
    // skip-link / language texts from the Motorsport header; its own title and description come from landing.json.
    out.settings = localized(data.settings, code, SHARED.settings);
    out.header = localized(data.header, code, SHARED.header);
    out.landing = localized(data.landing, code, SHARED.landing);
    out.settings.siteTitle = out.landing.siteTitle;
    out.settings.siteDescription = out.landing.siteDescription;
  } else {
    const src = sourceOf(data, kind);
    for (const key of SECTIONS) {
      if (key === "settings") continue;
      out[key] = localized(src[key], code, SHARED[key]);
    }
    // Brand name, address and (unless the side sets its own) share image are common Site settings;
    // the Print & Install side only adds its own title, description and share image.
    out.settings = localized(data.settings, code, SHARED.settings);
    if (kind === "print") {
      const own = localized(src.settings, code);
      out.settings.siteTitle = own.siteTitle;
      out.settings.siteDescription = own.siteDescription;
      const en = (src.settings || {}).en || {};
      if (en.shareImage) out.settings.shareImage = en.shareImage;
    }
  }
  // Used for canonical, hreflang and Open Graph URLs; an editor may type a trailing slash.
  out.settings.siteUrl = String(out.settings.siteUrl || "").replace(/\/+$/, "");
  // The one brand name (Site settings → Site/brand name), shared by every language.
  out.settings.siteName = String(out.settings.siteName || "").trim();
  return out;
}

export function pageData(kind) {
  return {
    locales,
    pagination: { data: "locales", size: 1, alias: "locale" },
    eleventyComputed: {
      side: () => kind,
      lang: (data) => data.locale.code,
      year: () => new Date().getFullYear(),
      show: (data) => {
        const out = { elsewhere: kind === "landing" ? false : isOn(data, kind, "footer", "showElsewhere") };
        for (const key of TOGGLED) out[key] = kind === "landing" ? false : isOn(data, kind, key, "showSection");
        return out;
      },
      hiddenAnchors: (data) =>
        kind === "landing" ? [] : TOGGLED.filter((key) => !isOn(data, kind, key, "showSection")).map((key) => `#${key}`),
      permalink: (data) => pageUrl(kind, data.locale.code) + "index.html",
      pageUrl: (data) => pageUrl(kind, data.locale.code),
      // Language switcher / hreflang: the same page in every language.
      switcher: () => locales.map((l) => ({ ...l, url: pageUrl(kind, l.code) })),
      urls: (data) => ({
        landing: pageUrl("landing", data.locale.code),
        motorsport: pageUrl("motorsport", data.locale.code),
        print: pageUrl("print", data.locale.code),
      }),
      t: (data) => buildT(data, kind),
    },
  };
}
