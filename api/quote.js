// Quote form handler (Vercel serverless function, POST /api/quote).
// Validates the submission and emails it via Resend, photos attached.
// Env: RESEND_API_KEY, QUOTE_TO_EMAIL (recipient), QUOTE_FROM_EMAIL (verified sender).

export const MAX_FILES = 5;
// Vercel rejects request bodies over 4.5 MB, so the whole upload must stay below that.
export const MAX_TOTAL_BYTES = 4 * 1024 * 1024;
export const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"];
const HEIF_BRANDS = new Set(["heic", "heix", "mif1", "msf1"]);
const EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/heic": "heic", "image/heif": "heif" };
const LANGS = new Set(["en", "et", "ru"]);
// Which side of the site the form was sent from (hidden field `side`); an unknown value counts as Motorsport.
export const SIDES = { motorsport: "Motorsport", print: "Print & Install" };
const SIDE_FOLDERS = { motorsport: "motorsport/", print: "print-install/" };
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const LIMITS = { name: 200, email: 200, phone: 60, vehicle: 200, race_date: 20, finish: 200, brief: 5000 };

// Check the file's leading bytes so a renamed non-image can't slip through on its claimed type.
function looksLikeImage(bytes, type) {
  const b = (i) => bytes[i];
  const ascii = (from, to) => String.fromCharCode(...bytes.subarray(from, to));
  switch (type) {
    case "image/jpeg": return b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff;
    case "image/png": return b(0) === 0x89 && ascii(1, 4) === "PNG";
    case "image/gif": return ascii(0, 4) === "GIF8";
    case "image/webp": return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
    case "image/heic":
    // HEIF is an ISO-BMFF container like MP4/MOV, so the brand after "ftyp" must be an image one.
    case "image/heif": return ascii(4, 8) === "ftyp" && HEIF_BRANDS.has(ascii(8, 12));
    default: return false;
  }
}

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// The extension always comes from the verified type, never from the sender's filename.
const safeFilename = (name, i, type) => {
  const base = String(name || "").replace(/\.[^.]*$/, "").replace(/[^\w\- ]+/g, "_").slice(0, 100).trim();
  return `${base || `photo-${i + 1}`}.${EXTENSIONS[type]}`;
};

export class ValidationError extends Error {}

// Parse and validate the form. Returns null for honeypot hits (silently accepted).
export async function parseSubmission(form) {
  if (String(form.get("bot-field") || "").trim()) return null;

  const text = (key) => String(form.get(key) ?? "").trim();
  const fields = {};
  for (const [key, max] of Object.entries(LIMITS)) {
    fields[key] = text(key);
    if (fields[key].length > max) throw new ValidationError(`Field "${key}" is too long.`);
  }
  if (!fields.name) throw new ValidationError("Name is required.");
  if (!EMAIL_RE.test(fields.email)) throw new ValidationError("A valid email is required.");
  if (!fields.brief) throw new ValidationError("Brief is required.");

  const language = LANGS.has(text("language")) ? text("language") : "en";
  const need = form.getAll("need[]").map((v) => String(v).trim().slice(0, 200)).filter(Boolean).slice(0, 30);

  // JS submissions send photo_1..photo_5; the no-JS fallback sends several files under photo_1.
  const files = [...form.entries()]
    .filter(([k, v]) => /^photo_\d+$/.test(k) && typeof v === "object" && v && v.size > 0)
    .map(([, v]) => v);
  if (files.length > MAX_FILES) throw new ValidationError(`At most ${MAX_FILES} photos.`);
  const total = files.reduce((sum, f) => sum + f.size, 0);
  if (total > MAX_TOTAL_BYTES) throw new ValidationError("Photos are too large.");

  const attachments = [];
  for (const [i, file] of files.entries()) {
    const type = String(file.type || "").toLowerCase();
    if (!ALLOWED_TYPES.includes(type)) throw new ValidationError("Only image files can be attached.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!looksLikeImage(bytes, type)) throw new ValidationError("Only image files can be attached.");
    attachments.push({ filename: safeFilename(file.name, i, type), content: Buffer.from(bytes).toString("base64") });
  }

  const side = Object.hasOwn(SIDES, text("side")) ? text("side") : "motorsport";

  return { ...fields, language, side, need, attachments };
}

// Line breaks in a subject could break the email header.
const oneLine = (v) => String(v).replace(/[\r\n\u2028\u2029]+/g, " ").trim();

export function buildEmail(s) {
  const sideLabel = SIDES[s.side] || SIDES.motorsport;
  const rows = [
    ["Side", sideLabel],
    ["Name", s.name],
    ["Email", s.email],
    ["Phone", s.phone],
    ["Vehicle", s.vehicle],
    ["What they need", s.need.join(", ")],
    ["Race / deadline date", s.race_date],
    ["Finish", s.finish],
    ["Page language", s.language],
    ["Photos attached", String(s.attachments.length)],
  ];
  const textBody = [...rows.map(([k, v]) => `${k}: ${v || "—"}`), "", "Brief:", s.brief].join("\n");
  const htmlBody =
    `<table cellpadding="6" style="border-collapse:collapse;font-family:sans-serif;font-size:14px">` +
    rows.map(([k, v]) => `<tr><th align="left" valign="top">${escapeHtml(k)}</th><td>${escapeHtml(v || "—")}</td></tr>`).join("") +
    `</table><h3 style="font-family:sans-serif">Brief</h3>` +
    `<p style="font-family:sans-serif;font-size:14px;white-space:pre-wrap">${escapeHtml(s.brief)}</p>`;
  return {
    subject: `[${sideLabel}] New quote request: ${oneLine(s.name)}${s.vehicle ? ` — ${oneLine(s.vehicle)}` : ""} [${s.language.toUpperCase()}]`.slice(0, 200),
    text: textBody,
    html: htmlBody,
  };
}

async function sendEmail(s, env) {
  const { subject, text, html } = buildEmail(s);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: env.QUOTE_FROM_EMAIL,
      to: env.QUOTE_TO_EMAIL.split(",").map((e) => e.trim()).filter(Boolean),
      reply_to: s.email,
      subject,
      text,
      html,
      attachments: s.attachments,
    }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

const pagePath = (lang, side = "motorsport") => `/${lang === "en" ? "" : lang + "/"}${SIDE_FOLDERS[side] || SIDE_FOLDERS.motorsport}`;

export async function handleQuote(request, env) {
  // fetch() from the page asks for JSON; a plain no-JS form post gets a redirect back to the page.
  const wantsJson = (request.headers.get("accept") || "").includes("application/json");
  const reply = (status, body, lang, side) =>
    wantsJson
      ? Response.json(body, { status })
      : status === 200
        ? new Response(null, { status: 303, headers: { Location: `${pagePath(lang, side)}?sent=1#quote` } })
        : new Response(body.error, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

  if (!env.RESEND_API_KEY || !env.QUOTE_TO_EMAIL || !env.QUOTE_FROM_EMAIL) {
    console.error("[quote] Missing RESEND_API_KEY, QUOTE_TO_EMAIL or QUOTE_FROM_EMAIL");
    return reply(500, { error: "Form is not configured." });
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return reply(400, { error: "Invalid form data." });
  }

  let submission;
  try {
    submission = await parseSubmission(form);
  } catch (err) {
    if (err instanceof ValidationError) return reply(400, { error: err.message });
    throw err;
  }
  if (!submission) return reply(200, { ok: true }, "en"); // honeypot: pretend it worked

  try {
    await sendEmail(submission, env);
  } catch (err) {
    console.error("[quote]", err.message);
    return reply(502, { error: "Could not send the message." });
  }
  return reply(200, { ok: true }, submission.language, submission.side);
}

export function POST(request) {
  return handleQuote(request, process.env);
}
