// Browser test for the hero slideshow (src/assets/js/main.js): builds the site, serves _site and
// runs the rotation on Playwright's fake clock for several full cycles.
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

const slideName = (src) => (src.match(/\/img\/(.+?)-[\w-]{6}-\d+\.\w+$/) || [, src])[1];

// Runs the page clock in small steps and records which photo is active after each transition.
async function run(page, { transitions, maxSteps = 400 }) {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const seen = [];
  for (let i = 0; i < maxSteps && seen.length < transitions; i++) {
    await page.clock.runFor(250);
    await page.waitForTimeout(5); // let real image loading / decoding make progress
    const state = await page.evaluate(() => {
      const active = [...document.querySelectorAll(".hero__slide.is-active")];
      return { count: active.length, src: active[0] && active[0].querySelector("img").currentSrc };
    });
    assert.equal(state.count, 1, `exactly one active slide (step ${i})`);
    if (state.src && state.src !== seen.at(-1)) seen.push(state.src);
  }
  assert.deepEqual(errors, [], "no script errors");
  return seen.map(slideName);
}

async function openHero(blockImage) {
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
  if (blockImage) await page.route((u) => u.pathname.includes(`/img/${blockImage}`), (r) => r.fulfill({ status: 404 }));
  await page.clock.install();
  await page.goto(base + "/motorsport/", { waitUntil: "load" });
  const slides = JSON.parse(await page.getAttribute("[data-hero-slides]", "data-slides"));
  const firstSrc = await page.evaluate(() => document.querySelector(".hero__slide img").currentSrc);
  return { page, names: [slideName(firstSrc), ...slides.map((s) => slideName(s.src))] };
}

test("slideshow cycles through every photo, including the first, for 3+ full cycles", async () => {
  const { page, names } = await openHero();
  assert.ok(names.length >= 2, "content has at least two hero images");
  const cycles = 3;
  const seen = await run(page, { transitions: names.length * cycles + 1 });
  const expected = Array.from({ length: names.length * cycles + 1 }, (_, i) => names[i % names.length]);
  assert.deepEqual(seen, expected);
  await page.close();
});

test("a photo that fails to load is skipped cleanly and the rest keep cycling", async () => {
  // Block the second configured hero photo, whatever it is, so the test doesn't depend on specific content.
  const configured = JSON.parse(fs.readFileSync("content/hero.json", "utf8")).en.images;
  assert.ok(configured.length >= 3, "needs at least 3 hero images so 2 keep cycling");
  const blocked = path.basename(configured[1].image, path.extname(configured[1].image));
  const { page, names } = await openHero(blocked);
  const working = names.filter((n) => n !== blocked);
  assert.ok(working.length < names.length, "the blocked photo is in the content");
  const seen = await run(page, { transitions: working.length * 3 + 1 });
  const expected = Array.from({ length: working.length * 3 + 1 }, (_, i) => working[i % working.length]);
  assert.deepEqual(seen, expected);
  assert.equal(await page.locator(".hero__slide").count(), working.length, "broken slide removed from the page");
  await page.close();
});
