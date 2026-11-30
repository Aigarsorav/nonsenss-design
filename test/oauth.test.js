import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { handleAuth, handleCallback } from "../api/_lib/oauth.js";

const ENV = { GITHUB_OAUTH_CLIENT_ID: "cid", GITHUB_OAUTH_CLIENT_SECRET: "secret" };
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

test("/api/auth redirects to GitHub with state cookie", () => {
  const res = handleAuth(new Request("https://site.test/api/auth?provider=github&scope=repo"), ENV);
  assert.equal(res.status, 302);
  const loc = new URL(res.headers.get("location"));
  assert.equal(loc.origin + loc.pathname, "https://github.com/login/oauth/authorize");
  assert.equal(loc.searchParams.get("client_id"), "cid");
  assert.equal(loc.searchParams.get("redirect_uri"), "https://site.test/api/callback");
  assert.equal(loc.searchParams.get("scope"), "repo,user");
  const state = loc.searchParams.get("state");
  assert.match(state, /^[0-9a-f]{32}$/);
  assert.match(res.headers.get("set-cookie"), new RegExp(`decap_oauth_state=${state};.*HttpOnly.*Secure`));
});

test("/api/auth ignores unknown scopes and fails without config", () => {
  const res = handleAuth(new Request("https://site.test/api/auth?scope=admin:org"), ENV);
  assert.equal(new URL(res.headers.get("location")).searchParams.get("scope"), "repo,user");
  assert.equal(handleAuth(new Request("https://site.test/api/auth"), {}).status, 500);
});

test("/api/callback exchanges code and posts token to the CMS", async () => {
  let exchanged;
  globalThis.fetch = async (url, init) => {
    exchanged = { url, body: JSON.parse(init.body) };
    return Response.json({ access_token: "gho_abc" });
  };
  const req = new Request("https://site.test/api/callback?code=xyz&state=s1", { headers: { cookie: "a=b; decap_oauth_state=s1" } });
  const res = await handleCallback(req, ENV);
  const html = await res.text();
  assert.equal(exchanged.url, "https://github.com/login/oauth/access_token");
  assert.deepEqual(exchanged.body, { client_id: "cid", client_secret: "secret", code: "xyz", redirect_uri: "https://site.test/api/callback" });
  assert.ok(html.includes('authorization:github:success:{\\"token\\":\\"gho_abc\\",\\"provider\\":\\"github\\"}'));
  assert.ok(html.includes("e.origin !== window.location.origin"), "token only goes to same-origin CMS");
  assert.match(res.headers.get("set-cookie"), /Max-Age=0/);
});

test("/api/callback rejects a mismatched state without calling GitHub", async () => {
  globalThis.fetch = async () => { throw new Error("should not be called"); };
  const req = new Request("https://site.test/api/callback?code=xyz&state=evil", { headers: { cookie: "decap_oauth_state=s1" } });
  const html = await (await handleCallback(req, ENV)).text();
  assert.ok(html.includes("authorization:github:error:"));
  assert.ok(!html.includes("token"));
});

test("/api/callback reports GitHub errors and escapes them", async () => {
  globalThis.fetch = async () => Response.json({ error: "bad_verification_code" });
  const req = new Request("https://site.test/api/callback?code=x&state=s1", { headers: { cookie: "decap_oauth_state=s1" } });
  const html = await (await handleCallback(req, ENV)).text();
  assert.ok(html.includes("authorization:github:error:"));
  const req2 = new Request("https://site.test/api/callback?error_description=%3C/script%3E", {});
  const html2 = await (await handleCallback(req2, ENV)).text();
  assert.ok(!html2.includes("</script></script>") && html2.includes("\\u003c/script>"));
});
