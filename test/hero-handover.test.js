// Browser test for the hero dissolve (src/assets/js/main.js): the canvas frame right before the
// real slide takes over must match the frame right after it (no jump in crop, scale or position).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const SITE = path.resolve("_site");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".jpeg": "image/jpeg", ".png": "image/png", ".woff2": "font/woff2" };
let server, base, browser;

before(async () => {
  execSync("npx @11ty/eleventy --quiet", { stdio: "ignore" });
  server = http.createServer((req, res) => {
    let file = path.join(SITE, decodeURIComponent(new URL(req.url, "http://x").pathname));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!file.startsWith(SITE) || !fs.existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
  server?.close();
});

// Compares two PNGs in a blank page: mean channel difference (0-255) and share of pixels that differ visibly.
async function diff(a, b) {
  const page = await browser.newPage();
  const result = await page.evaluate(async ([a, b]) => {
    const load = (b64) => new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = rej;
      img.src = "data:image/png;base64," + b64;
    });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    if (ia.width !== ib.width || ia.height !== ib.height) return { sizeMismatch: true };
    const px = (img) => {
      const c = new OffscreenCanvas(img.width, img.height);
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, img.width, img.height).data;
    };
    const da = px(ia), db = px(ib);
    let sum = 0, bad = 0;
    for (let i = 0; i < da.length; i += 4) {
      const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]));
      sum += d;
      if (d > 32) bad++;
    }
    const n = da.length / 4;
    return { mean: sum / n, badShare: bad / n };
  }, [a.toString("base64"), b.toString("base64")]);
  await page.close();
  return result;
}

const SIZES = [
  [390, 844],
  [1440, 900],
  [2560, 1440],
];

for (const [width, height] of SIZES) {
  for (const dpr of [1, 2]) {
    test(`no jump at handover: ${width}x${height} @${dpr}x`, async () => {
      const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.clock.install();
      await page.goto(base + "/motorsport/", { waitUntil: "load" });
      // Only the photo layers matter; hide the copy, shades and header that sit on top.
      await page.addStyleTag({ content: ".site-header, .hero__shade, .hero__content { visibility: hidden !important; }" });
      const clip = await page.locator(".hero__media").boundingBox();
      const shot = () => page.screenshot({ clip, animations: "disabled" });
      const activeSrc = () => page.evaluate(() => document.querySelector(".hero__slide.is-active img").currentSrc);
      const canvasShown = () => page.evaluate(() => { const c = document.querySelector(".hero__canvas"); return !!c && !c.hidden; });

      const startSrc = await activeSrc();
      // Run until the dissolve has finished and the new slide is active, with the canvas still on top.
      let i = 0;
      for (; i < 2000 && (await activeSrc()) === startSrc; i++) {
        await page.clock.runFor(16);
        await page.waitForTimeout(2); // let real image loading / decoding make progress
      }
      assert.notEqual(await activeSrc(), startSrc, "a transition happened");
      assert.ok(await canvasShown(), "canvas still covers the new slide right before handover");
      const before = await shot();

      for (let j = 0; j < 20 && (await canvasShown()); j++) await page.clock.runFor(16);
      assert.equal(await canvasShown(), false, "canvas handed over to the real slide");
      const after = await shot();

      const d = await diff(before, after);
      assert.ok(!d.sizeMismatch, "same screenshot size");
      assert.ok(d.mean < 2 && d.badShare < 0.001, `frames match (mean diff ${d.mean.toFixed(2)}, visibly different pixels ${(d.badShare * 100).toFixed(2)}%)`);
      assert.deepEqual(errors, [], "no script errors");
      await page.close();
    });
  }
}
