# Nonsenss — website

Static site (landing page + two one-page sides, Motorsport and Print & Install) built with [Eleventy](https://www.11ty.dev/) (vanilla CSS + vanilla JS, no frameworks), hosted on Vercel, edited through [Decap CMS](https://decapcms.org/) at `/admin`.

```
content/        ← every text and image on the site (edited by the CMS): content/*.json = Motorsport, content/print/*.json = Print & Install, content/landing.json = landing page
images/         ← source photos; images/uploads is where the CMS puts new ones
src/            ← templates (Nunjucks), CSS, JS, CMS config — layout is fixed here
  _includes/    ← base layout + one partial per section
  assets/       ← css/main.css, js/main.js, favicon
  admin/        ← Decap CMS (index.html + config.yml)
eleventy.config.js  ← build: content → HTML, image resizing/compression
api/           ← Vercel serverless functions: quote form email (quote.js), CMS GitHub login (auth.js, callback.js)
vercel.json     ← Vercel build settings + cache/security headers
test/          ← unit tests for the functions (npm test)
_site/          ← build output (generated, not committed)
```

## Local development

Requires Node 22+.

```bash
npm install
npm run dev        # http://localhost:8080 with live reload
npm run build      # writes the production site to _site/
npm test           # tests for the api/ functions
```

Everything a client can change lives in `content/*.json`. Templates never contain copy or image paths; if you need a new field, add it to the JSON, the template and `src/admin/config.yml`.

Images referenced from `content/` are resized and compressed at build time by `@11ty/eleventy-img` (WebP + JPEG, several widths, served from `/img/`). Upload the best-quality original; the build takes care of the rest.

## Deploy to Vercel

First-time setup (Resend, GitHub OAuth app, Vercel import, environment variables, domain) is described step by step in [MIGRATION.md](MIGRATION.md).
After that, every push to `main` (including CMS edits) rebuilds the site.

### Quote form

The form posts to `/api/quote` (`api/quote.js`), which emails each submission through [Resend](https://resend.com) to `QUOTE_TO_EMAIL`, sent from `QUOTE_FROM_EMAIL`, with Reply-To set to the customer. The email includes every field, the chosen "What do you need" options, the "Finish" choice, the page language (`en`, `et` or `ru`) and up to five photos as attachments.

Photos are checked on the server (images only, by type and file signature; at most 5, 4 MB together, because Vercel accepts at most 4.5 MB per request). The site downsizes very large photos in the browser before sending. Spam protection is the honeypot field (`bot-field`): filled-in submissions are accepted silently and dropped. Without JavaScript the form still works and returns to the page with the success message.

## Content editing (Decap CMS)

The editor lives at `https://<your-site>/admin/`. Editors log in with their GitHub account, and every save is a commit to `main`, which triggers a rebuild (live in ~1–2 minutes).

### 1. GitHub login

Login runs through the site's own GitHub OAuth handler (`api/auth.js` and `api/callback.js`), configured with `GITHUB_OAUTH_CLIENT_ID` and `GITHUB_OAUTH_CLIENT_SECRET`. The GitHub OAuth app's callback URL is `https://<your-domain>/api/callback`; see [MIGRATION.md](MIGRATION.md).

`src/admin/config.yml` points at `aigarsorav/nonsenss-design`, branch `main`, with `auth_endpoint: api/auth`; `src/admin/index.njk` sets the OAuth base URL to the domain the editor is opened on. If the repo or branch ever changes, update `config.yml`.

### 2. Give the site owner access

Anyone who edits content needs **write access to the GitHub repository**:

1. GitHub repo → **Settings → Collaborators → Add people**, enter their GitHub username.
2. They accept the invitation by email.
3. They open `https://<your-site>/admin/`, click **Login with GitHub**, authorise the OAuth app once.

(If the repo is owned by an organisation, add them to a team with write access instead.)

### 3. What can be edited

Everything textual, every image, and every list (projects, categories, services, steps, keywords, form options). Layout, colours and typography are fixed. Each field in the CMS has a hint explaining where it appears.

Notes for editors:
- **Work → Filter categories** can be added, renamed, removed and reordered. "All work" is always the first filter. Each category has a short technical ID (e.g. `wraps`) that projects point to — keep IDs stable; rename the names freely.
- **Work → Projects**: the first gallery photo is the card cover. Drag the handle to reorder projects or gallery photos.
- **Hero → Hero images**: 1–8 background photos (shared by all languages, alt text per language), shown in turn with a pixel-grid transition; *Seconds per image* sets the pace. One photo = no rotation. Visitors who prefer reduced motion get a slow crossfade.
- **Header & menu → Logo size – desktop / phone**: 50–150 % of the standard logo height. The header never gets taller; a big logo is capped so it can't run into the menu.
- Headline fields: press Enter to force a line break. The lime-coloured part of the hero headline is its own field.
- **Header & menu → Logo image / Logo display**: upload an SVG, PNG or WebP logo (light-coloured, transparent background — the header and footer are dark) and choose *Text only* (default), *Logo only* or *Logo + text*. The logo is scaled to the header height (28 px on phones, 34 px on desktop) whatever size is uploaded. *Use the logo in the footer* swaps the footer brand name for the same image, and *Favicon* replaces the browser-tab icon. Logo, display mode and favicon are shared by all languages; the logo description (alt text) is per language.

### 4. Languages

The site exists in English (`/`), Estonian (`/et/`) and Russian (`/ru/`), with a language switcher in the header and the phone menu, `hreflang` tags, and `<html lang>` per page. Images and project galleries are shared; only texts differ.

In the CMS, every section is edited with Decap's built-in i18n: pick **EN** at the top of the editor and use the locale toggle to show **ET** and **RU** next to it. Nothing is translated automatically — each language is written by hand.

- Fields marked as the same for every language (photos, email, phone, links) are edited once, in the EN column.
- Lists of texts (services, process steps, keywords, form options, …) exist once per language. Keep them in the same order so the numbering lines up.
- **Projects and categories are one shared list** (Decap can't share photos inside a translated list), so they appear in the EN column only, with English / Estonian / Russian sub-fields for the texts.
- On the Russian page, headings use *Roboto Flex* instead of *Archivo*, because Archivo has no Cyrillic glyphs; the width/weight match the English design.

Under the hood each `content/*.json` file is `{ "en": {…}, "et": {…}, "ru": {…} }`. Any field missing from a language falls back to English at build time.

## Custom domain

See step 5 of [MIGRATION.md](MIGRATION.md). After changing the domain, update `siteUrl` in **Site settings (SEO)** in the CMS (or `content/settings.json`) and the GitHub OAuth app's Homepage and callback URLs.

## Checks

- `npm run build` must succeed with no warnings about missing images.
- `npm test` passes (quote form and OAuth functions).
