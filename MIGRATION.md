# Moving from Netlify to Vercel — manual steps

The code is ready: `vercel.json` (build + headers), `api/quote.js` (quote form → email via Resend),
`api/auth.js` + `api/callback.js` (GitHub login for Decap CMS). What's left has to be done by hand
in Resend, GitHub and Vercel. Do it in this order.

Keep the Netlify site running until step 5 is done; the live domain stays on Netlify until you move DNS.

## 1. Resend (email for the quote form)

1. Sign up at <https://resend.com>.
2. **Domains → Add domain** → enter `nonsenss.com` (or a subdomain such as `mail.nonsenss.com`).
3. Add the DNS records Resend shows (SPF/DKIM `TXT` + `MX`) at your DNS provider, then click **Verify**.
   Until the domain is verified, Resend only sends from `onboarding@resend.dev` and only to your own Resend login address.
4. **API Keys → Create API key** → permission *Sending access*, domain = the one above. Copy the key (`re_…`); it's shown once.

## 2. GitHub OAuth app (CMS login)

Reuse the existing OAuth app (GitHub → **Settings → Developer settings → OAuth Apps → Nonsenss CMS**) or create a new one.

- **Homepage URL**: `https://nonsenss.com` (or the `*.vercel.app` URL until the domain is moved)
- **Authorization callback URL**: `https://nonsenss.com/api/callback`
  (replaces `https://api.netlify.com/auth/done`)
- Copy the **Client ID**. Click **Generate a new client secret** and copy it (shown once).

GitHub allows one callback URL per app, so login works only on the domain you enter here.
To test on the `*.vercel.app` URL before moving the domain, put `https://<project>.vercel.app/api/callback`
there first, and change it to `https://nonsenss.com/api/callback` after step 5.
(Changing it breaks the CMS login on Netlify, which is fine once you're testing Vercel.)

## 3. Import the repo in Vercel

1. <https://vercel.com/new> → **Import Git Repository** → pick `aigarsorav/nonsenss-design`
   (install the Vercel GitHub app for that repo if asked).
2. Framework preset: **Eleventy** (detected). Build command, output directory (`_site`) and Node 22 come from
   `vercel.json` / `package.json`; leave the overrides off.
3. Before clicking **Deploy**, open **Environment Variables** and add the ones below.

## 4. Environment variables

Vercel → Project → **Settings → Environment Variables**. Tick **Production** and **Preview** for each.

| Name | Value | Where to get it |
|---|---|---|
| `RESEND_API_KEY` | `re_…` | Resend → API Keys (step 1.4) |
| `QUOTE_TO_EMAIL` | e.g. `hello@nonsenss.com` | The inbox that should receive quote requests. Several: comma-separated. |
| `QUOTE_FROM_EMAIL` | e.g. `Nonsenss website <quotes@nonsenss.com>` | Any address on the domain you verified in Resend (the mailbox doesn't need to exist). |
| `GITHUB_OAUTH_CLIENT_ID` | `Ov23li…` | GitHub OAuth app (step 2) |
| `GITHUB_OAUTH_CLIENT_SECRET` | 40-char secret | GitHub OAuth app (step 2) |

Environment variables only apply to new deployments: after adding or changing one, go to **Deployments → ⋯ → Redeploy**.

Check on the `*.vercel.app` URL:
- Send a quote with a photo → the email arrives with all fields, the page language and the photo attached;
  replying to it goes to the customer.
- `/admin/` → **Login with GitHub** → the editor opens (needs the callback URL from step 2 to point at this domain).

## 5. Move the domain

1. Vercel → Project → **Settings → Domains → Add** `nonsenss.com` and `www.nonsenss.com`
   (Vercel suggests redirecting one to the other).
2. At your DNS provider, replace the Netlify records with what Vercel shows, typically:
   - `A` `@` → `76.76.21.21`
   - `CNAME` `www` → `cname.vercel-dns.com`
   If the domain uses Netlify DNS (nameservers `*.nsone.net`), first move the nameservers back to your registrar
   or to Vercel, and copy over any other records (e.g. the Resend and mail `MX`/`TXT` records).
3. Wait until Vercel shows the domain as valid; it issues the HTTPS certificate itself.
4. Update the GitHub OAuth app's Homepage and callback URL to the real domain (step 2), if you used the vercel.app URL.

## 6. Turn off Netlify

Once the site, the quote form and the CMS login work on the real domain:

1. Netlify → Site → **Site configuration → Build & deploy → Stop builds** (or delete the site).
2. Netlify → **Access & security → OAuth**: remove the GitHub provider.
3. Optional: download old submissions from **Forms → quote** first; they don't move to Vercel.

## Notes

- Quote photos: up to 5, images only (JPEG, PNG, WebP, GIF, HEIC), 4 MB together. The browser shrinks big photos
  before sending. The limit comes from Vercel's 4.5 MB request size for functions.
- If quote emails stop arriving: Vercel → Project → **Logs**, filter by `/api/quote`; Resend → **Emails** shows each send.
- CMS editors still need write access to the GitHub repo (unchanged).
