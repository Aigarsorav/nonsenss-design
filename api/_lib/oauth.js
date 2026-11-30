// GitHub OAuth for Decap CMS (replaces Netlify's OAuth broker).
// /api/auth sends the editor to GitHub; /api/callback swaps the code for a token
// and hands it to the CMS window with Decap's postMessage handshake.
// Env: GITHUB_OAUTH_CLIENT_ID, GITHUB_OAUTH_CLIENT_SECRET.

import crypto from "node:crypto";

const STATE_COOKIE = "decap_oauth_state";
const SCOPES = new Set(["repo", "public_repo"]);

const callbackUrl = (request) => new URL("/api/callback", request.url).toString();

function readCookie(request, name) {
  const match = (request.headers.get("cookie") || "").match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return match ? decodeURIComponent(match[1]) : "";
}

export function handleAuth(request, env) {
  if (!env.GITHUB_OAUTH_CLIENT_ID) return new Response("GitHub OAuth is not configured.", { status: 500 });
  const requested = new URL(request.url).searchParams.get("scope");
  const scope = SCOPES.has(requested) ? requested : "repo";
  const state = crypto.randomBytes(16).toString("hex");
  const github = new URL("https://github.com/login/oauth/authorize");
  github.search = new URLSearchParams({
    client_id: env.GITHUB_OAUTH_CLIENT_ID,
    redirect_uri: callbackUrl(request),
    scope: `${scope},user`,
    state,
  });
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return new Response(null, {
    status: 302,
    headers: {
      Location: github.toString(),
      "Set-Cookie": `${STATE_COOKIE}=${state}; Path=/api; HttpOnly; SameSite=Lax; Max-Age=600${secure}`,
    },
  });
}

// The popup posts "authorizing:github" to the CMS; when the CMS answers, it receives the result,
// but only if the CMS window is on this same site.
function popupPage(status, payload) {
  // Escape "<" so nothing in the payload can close the <script> tag.
  const message = JSON.stringify(`authorization:github:${status}:${JSON.stringify(payload)}`).replace(/</g, "\\u003c");
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>Logging in…</title></head><body>
<p>${status === "success" ? "Logged in. You can close this window." : "Login failed. Close this window and try again."}</p>
<script>
(function () {
  if (!window.opener) return;
  // Keep listening until the CMS on this site answers; messages from other origins are ignored.
  window.addEventListener("message", function onMessage(e) {
    if (e.origin !== window.location.origin) return;
    window.removeEventListener("message", onMessage);
    window.opener.postMessage(${message}, e.origin);
  });
  window.opener.postMessage("authorizing:github", window.location.origin);
})();
</script></body></html>`;
  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Set-Cookie": `${STATE_COOKIE}=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0`,
    },
  });
}

export async function handleCallback(request, env) {
  if (!env.GITHUB_OAUTH_CLIENT_ID || !env.GITHUB_OAUTH_CLIENT_SECRET) {
    return popupPage("error", { message: "GitHub OAuth is not configured." });
  }
  const params = new URL(request.url).searchParams;
  const code = params.get("code");
  const state = params.get("state");
  const expected = readCookie(request, STATE_COOKIE);
  if (!code || !state || !expected || state !== expected) {
    // Fixed text only: nothing from the query string ends up in the page.
    return popupPage("error", { message: params.get("error") ? "GitHub login was cancelled or denied." : "Invalid login state." });
  }
  try {
    const res = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: env.GITHUB_OAUTH_CLIENT_ID,
        client_secret: env.GITHUB_OAUTH_CLIENT_SECRET,
        code,
        redirect_uri: callbackUrl(request),
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.access_token) throw new Error(data.error_description || data.error || `HTTP ${res.status}`);
    return popupPage("success", { token: data.access_token, provider: "github" });
  } catch (err) {
    console.error("[oauth]", err.message);
    return popupPage("error", { message: "Could not complete GitHub login." });
  }
}
