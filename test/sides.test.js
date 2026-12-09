// Browser test for the landing page and the two sides: header links, portfolio (first category selected,
// photo grid + gallery popup), landing hover, and the side recorded by the quote form.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const SITE = path.resolve("_site");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webp": "image/webp", ".jpeg": "image/jpeg", ".png": "image/png", ".xml": "text/xml" };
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

const open = async (url, viewport = { width: 1440, height: 900 }) => {
  const page = await browser.newPage({ viewport });
  await page.goto(base + url, { waitUntil: "load" });
  return page;
};

test("header: logo goes to the landing page, switch link to the other side, in every language", async () => {
  const cases = [
    ["/motorsport/", "/", "/print-install/"], ["/et/motorsport/", "/et/", "/et/print-install/"], ["/ru/motorsport/", "/ru/", "/ru/print-install/"],
    ["/print-install/", "/", "/motorsport/"], ["/et/print-install/", "/et/", "/et/motorsport/"], ["/ru/print-install/", "/ru/", "/ru/motorsport/"],
  ];
  for (const [url, landing, other] of cases) {
    const page = await open(url);
    assert.equal(await page.getAttribute(".logo", "href"), landing, url);
    assert.equal(await page.getAttribute(".nav [data-switch-side]", "href"), other, url);
    assert.equal(await page.getAttribute("#mobile-menu [data-switch-side]", "href"), other, url);
    // the language switcher stays on the same side
    const langs = await page.$$eval(".lang--nav a", (as) => as.map((a) => a.getAttribute("href")));
    const folder = url.includes("motorsport") ? "motorsport/" : "print-install/";
    assert.deepEqual(langs, [`/${folder}`, `/et/${folder}`, `/ru/${folder}`], url);
    await page.close();
  }
});

test("landing: links to both sides, SEO tags, sitemap lists all nine pages", async () => {
  const page = await open("/ru/");
  assert.equal(await page.getAttribute('[data-side="motorsport"]', "href"), "/ru/motorsport/");
  assert.equal(await page.getAttribute('[data-side="print"]', "href"), "/ru/print-install/");
  assert.equal(await page.getAttribute('link[rel="canonical"]', "href"), "https://nonsenss.com/ru/");
  assert.equal(await page.$$eval('link[rel="alternate"]', (l) => l.length), 4);
  await page.close();
  const side = await open("/et/print-install/");
  assert.equal(await side.getAttribute('link[rel="canonical"]', "href"), "https://nonsenss.com/et/print-install/");
  assert.equal(await side.getAttribute('link[hreflang="x-default"]', "href"), "https://nonsenss.com/print-install/");
  await side.close();
  const xml = fs.readFileSync("_site/sitemap.xml", "utf8");
  assert.equal(xml.match(/<url>/g).length, 9);
});

test("landing: hovering a side makes it grow", async () => {
  const page = await open("/");
  const split = () => page.$eval(".landing", (el) => parseFloat(getComputedStyle(el).getPropertyValue("--split")));
  assert.equal(await split(), 50);
  await page.mouse.move(200, 450);
  await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector(".landing")).getPropertyValue("--split")) > 59);
  await page.mouse.move(1300, 450);
  await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector(".landing")).getPropertyValue("--split")) < 41);
  await page.close();
});

test("landing: stacks top/bottom on phones and a side is keyboard focusable", async () => {
  const page = await open("/", { width: 390, height: 844 });
  const els = await page.$$eval(".landing__side", (as) => as.map((a) => a.querySelector(".landing__content").getBoundingClientRect().top));
  assert.ok(els[0] < els[1] && els[1] - els[0] > 300);
  // skip link, three language links, then the first side
  for (let i = 0; i < 5; i++) await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.dataset.side), "motorsport");
  await page.close();
});

for (const url of ["/motorsport/", "/print-install/"]) {
  test(`${url} portfolio: no "All" filter, first category selected, photo grid opens the gallery`, async () => {
    const page = await open(url);
    const chips = await page.$$eval("[data-filter]", (b) => b.map((x) => [x.dataset.filter, x.getAttribute("aria-pressed")]));
    assert.equal(chips[0][0], "wraps");
    assert.ok(!chips.some(([f]) => f === "all"));
    assert.deepEqual(chips.map((c) => c[1]), ["true", "false", "false", "false", "false"]);
    assert.ok((await page.$$('.card:not([hidden])')).length > 0);
    assert.equal((await page.$$(".photogrid:not([hidden])")).length, 0);
    await page.click('[data-filter="graphics"]');
    await page.waitForSelector('.photogrid[data-category="graphics"]:not([hidden])');
    assert.equal((await page.$$(".card:not([hidden])")).length, 0);
    const items = await page.$$('.photogrid[data-category="graphics"] .photogrid__item');
    assert.equal(items.length, 2);
    await items[1].click();
    await page.waitForSelector("[data-lightbox].is-open");
    assert.equal((await page.textContent("[data-lb-counter]")).trim(), "2 / 2");
    await page.keyboard.press("ArrowRight");
    assert.equal((await page.textContent("[data-lb-counter]")).trim(), "1 / 2");
    await page.keyboard.press("Escape");
    await page.close();
  });
}

// WCAG relative luminance / contrast of two "rgb(...)" strings.
const lum = (c) => {
  const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

test("print side is a light theme with black panels; the quote form records the side", async () => {
  const read = async (url) => {
    const page = await open(url);
    const v = await page.evaluate(() => {
      const css = (sel, prop) => getComputedStyle(document.querySelector(sel))[prop];
      return {
        body: css("body", "backgroundColor"), text: css(".hero__title", "color"), eyebrowNum: css("#process .num", "color"),
        panel: css(".qform", "backgroundColor"), footer: css(".footer", "backgroundColor"), band: css(".band", "backgroundColor"),
        h2: css(".h2", "color"), muted: css(".work .label-tech", "color"),
      };
    });
    const side = await page.$eval('input[name="side"]', (i) => i.value);
    await page.close();
    return { v, side };
  };
  const m = await read("/motorsport/");
  const p = await read("/print-install/");
  assert.equal(m.side, "motorsport");
  assert.equal(p.side, "print");
  assert.ok(lum(p.v.body) > 0.8, "light main background");
  assert.ok(lum(m.v.body) < 0.01, "motorsport stays black");
  for (const k of ["panel", "footer", "band"]) assert.ok(lum(p.v[k]) < 0.01, `${k} is black on print`);
  assert.ok(contrast(p.v.h2, p.v.body) >= 7, "dark text on light");
  assert.ok(contrast(p.v.muted, p.v.body) >= 4.5, "muted text on light");
  assert.ok(contrast(p.v.eyebrowNum, p.v.body) >= 4.5, "accent text on light");
  assert.ok(lum(p.v.text) > 0.8, "hero text stays light over the dark hero");
});

test("print header: transparent with the light logo on top, solid light with the dark logo after scrolling; motorsport keeps a single logo", async () => {
  const page = await open("/print-install/");
  const state = () => page.evaluate(() => {
    const css = (sel, prop) => getComputedStyle(document.querySelector(sel))[prop];
    return { bar: css(".site-header__bar", "backgroundColor"), nav: css(".nav__link--switch", "color"), light: css(".logo__img--light", "opacity"), dark: css(".logo__img--dark", "opacity") };
  });
  const top = await state();
  assert.equal(top.bar, "rgba(0, 0, 0, 0)");
  assert.ok(lum(top.nav) > 0.8, "light nav text over the hero");
  assert.equal(top.light, "1"); assert.equal(top.dark, "0");
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = "auto"; window.scrollTo(0, 1500); });
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".logo__img--dark")).opacity === "1");
  const solid = await state();
  assert.ok(lum(solid.bar) > 0.7, "light bar");
  assert.ok(lum(solid.nav) < 0.05, "dark nav text on the light bar");
  assert.equal(solid.light, "0");
  assert.match(await page.getAttribute(".logo__img--dark", "src"), /ns-logo-dark/, "uses the dark logo set in the CMS");
  await page.close();
  const m = await open("/motorsport/");
  assert.equal(await m.$$eval(".logo__img", (i) => i.length), 1);
  await m.close();
});

test("print header without a dark logo falls back to a black silhouette of the main logo", () => {
  const html = fs.readFileSync("src/_includes/partials/header.njk", "utf8");
  assert.ok(html.includes("is-inverted") && html.includes("logoDark or logo"));
  assert.ok(fs.readFileSync("src/assets/css/main.css", "utf8").includes("filter: brightness(0)"));
});
