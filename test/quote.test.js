import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { handleQuote, buildEmail, MAX_TOTAL_BYTES } from "../api/quote.js";

const ENV = { RESEND_API_KEY: "re_test", QUOTE_TO_EMAIL: "owner@example.com", QUOTE_FROM_EMAIL: "Site <form@example.com>" };
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
const heif = (brand) => new Uint8Array([0, 0, 0, 0x18, ...Buffer.from("ftyp" + brand), 0, 0, 0, 0]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

let sent;
const realFetch = globalThis.fetch;
beforeEach(() => {
  sent = [];
  globalThis.fetch = async (url, init) => {
    sent.push({ url, body: JSON.parse(init.body), headers: init.headers });
    return new Response(JSON.stringify({ id: "1" }), { status: 200 });
  };
});
afterEach(() => { globalThis.fetch = realFetch; });

function validForm(extra = {}) {
  const f = new FormData();
  const fields = { language: "et", name: "Mari Tamm", email: "mari@example.com", phone: "+372 5555", vehicle: "Yamaha R6",
    race_date: "2027-04-01", finish: "Matte", brief: "Full race livery <b>please</b>", "bot-field": "", ...extra };
  for (const [k, v] of Object.entries(fields)) f.append(k, v);
  f.append("need[]", "Livery design");
  f.append("need[]", "Number boards");
  return f;
}

const post = (form, accept = "application/json") =>
  handleQuote(new Request("https://site.test/api/quote", { method: "POST", body: form, headers: { Accept: accept } }), ENV);

test("emails all fields, options, language and photos via Resend", async () => {
  const f = validForm();
  f.append("photo_1", new File([JPEG], "bike.jpg", { type: "image/jpeg" }));
  f.append("photo_2", new File([PNG], "side.png", { type: "image/png" }));
  const res = await post(f);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(sent.length, 1);
  const { url, body, headers } = sent[0];
  assert.equal(url, "https://api.resend.com/emails");
  assert.equal(headers.Authorization, "Bearer re_test");
  assert.equal(body.from, ENV.QUOTE_FROM_EMAIL);
  assert.deepEqual(body.to, ["owner@example.com"]);
  assert.equal(body.reply_to, "mari@example.com");
  for (const s of ["Mari Tamm", "mari@example.com", "+372 5555", "Yamaha R6", "Livery design, Number boards", "2027-04-01", "Matte", "Page language: et"]) {
    assert.ok(body.text.includes(s), `text missing ${s}`);
  }
  assert.ok(body.html.includes("&lt;b&gt;please&lt;/b&gt;"), "brief must be HTML-escaped");
  assert.deepEqual(body.attachments.map((a) => a.filename), ["bike.jpg", "side.png"]);
  assert.equal(body.attachments[0].content, Buffer.from(JPEG).toString("base64"));
});

test("honeypot submissions are accepted but not emailed", async () => {
  const res = await post(validForm({ "bot-field": "spam" }));
  assert.equal(res.status, 200);
  assert.equal(sent.length, 0);
});

test("rejects missing required fields and bad email", async () => {
  for (const extra of [{ name: "" }, { email: "nope" }, { brief: " " }]) {
    const res = await post(validForm(extra));
    assert.equal(res.status, 400, JSON.stringify(extra));
  }
  assert.equal(sent.length, 0);
});

test("rejects non-image files, even when renamed", async () => {
  const f1 = validForm();
  f1.append("photo_1", new File(["%PDF-1.4"], "a.pdf", { type: "application/pdf" }));
  assert.equal((await post(f1)).status, 400);
  const f2 = validForm();
  f2.append("photo_1", new File(["<script>"], "fake.jpg", { type: "image/jpeg" }));
  assert.equal((await post(f2)).status, 400);
  assert.equal(sent.length, 0);
});

test("rejects too many or too large photos", async () => {
  const many = validForm();
  for (let i = 1; i <= 6; i++) many.append(`photo_${i}`, new File([JPEG], `${i}.jpg`, { type: "image/jpeg" }));
  assert.equal((await post(many)).status, 400);
  const big = validForm();
  const bytes = new Uint8Array(MAX_TOTAL_BYTES + 1);
  bytes.set(JPEG);
  big.append("photo_1", new File([bytes], "big.jpg", { type: "image/jpeg" }));
  assert.equal((await post(big)).status, 400);
  assert.equal(sent.length, 0);
});

test("no-JS post with several files under photo_1 redirects back to the language page", async () => {
  const f = validForm();
  f.append("photo_1", new File([JPEG], "a.jpg", { type: "image/jpeg" }));
  f.append("photo_1", new File([JPEG], "b.jpg", { type: "image/jpeg" }));
  const res = await post(f, "text/html");
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), "/et/motorsport/?sent=1#quote");
  assert.equal(sent[0].body.attachments.length, 2);
});

test("empty file input is ignored", async () => {
  const f = validForm();
  f.append("photo_1", new File([], "", { type: "application/octet-stream" }));
  assert.equal((await post(f)).status, 200);
  assert.equal(sent[0].body.attachments.length, 0);
});

test("reports Resend failures and missing config", async () => {
  globalThis.fetch = async () => new Response("bad", { status: 422 });
  assert.equal((await post(validForm())).status, 502);
  const res = await handleQuote(new Request("https://site.test/api/quote", { method: "POST", body: validForm() }), {});
  assert.equal(res.status, 500);
});

test("attachment extension comes from the verified type, not the sender's filename", async () => {
  const f = validForm();
  f.append("photo_1", new File([JPEG], "invoice.pdf.exe", { type: "image/jpeg" }));
  f.append("photo_2", new File([PNG], "no-extension", { type: "image/png" }));
  f.append("photo_3", new File([heif("heic")], "../../IMG 1.HEIC", { type: "image/heic" }));
  f.append("photo_4", new File([JPEG], ".htaccess", { type: "image/jpeg" }));
  assert.equal((await post(f)).status, 200);
  assert.deepEqual(sent[0].body.attachments.map((a) => a.filename), ["invoice_pdf.jpg", "no-extension.png", "_IMG 1.heic", "photo-4.jpg"]);
});

test("HEIC/HEIF accepted only with an image brand; MP4/MOV rejected", async () => {
  for (const brand of ["heic", "heix", "mif1", "msf1"]) {
    const f = validForm();
    f.append("photo_1", new File([heif(brand)], "a.heic", { type: brand === "mif1" ? "image/heif" : "image/heic" }));
    assert.equal((await post(f)).status, 200, brand);
  }
  for (const brand of ["isom", "mp42", "qt  "]) {
    const f = validForm();
    f.append("photo_1", new File([heif(brand)], "clip.heic", { type: "image/heic" }));
    assert.equal((await post(f)).status, 400, brand);
  }
});

test("line breaks are stripped from name and vehicle in the subject", () => {
  const { subject } = buildEmail({ name: "Mari\r\nBcc: x@evil.test", vehicle: "R6\nX", email: "m@example.com", phone: "", race_date: "",
    finish: "", brief: "b", need: [], language: "en", attachments: [] });
  assert.equal(subject, "[Motorsport] New quote request: Mari Bcc: x@evil.test — R6 X [EN]");
  assert.ok(!/[\r\n]/.test(subject));
});

test("the side the form came from is in the subject and the body (Print & Install)", async () => {
  const res = await post(validForm({ side: "print" }));
  assert.equal(res.status, 200);
  const { body } = sent[0];
  assert.equal(body.subject, "[Print & Install] New quote request: Mari Tamm — Yamaha R6 [ET]");
  assert.ok(body.text.includes("Side: Print & Install"));
});

test("a missing or unknown side counts as Motorsport", async () => {
  await post(validForm());
  await post(validForm({ side: "<script>" }));
  for (const { body } of sent) assert.ok(body.subject.startsWith("[Motorsport] New quote request"), body.subject);
});

test("no-JS post from Print & Install redirects back to that side's page", async () => {
  const f = validForm({ side: "print", language: "ru" });
  f.append("photo_1", new File([JPEG], "a.jpg", { type: "image/jpeg" }));
  const res = await post(f, "text/html");
  assert.equal(res.headers.get("location"), "/ru/print-install/?sent=1#quote");
});
