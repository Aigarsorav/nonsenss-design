import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { pageData, pageUrl } from "../src/_lib/site-data.js";

const data = pageData("motorsport");

const read = (name) => JSON.parse(fs.readFileSync(`content/${name}.json`, "utf8"));
const content = Object.fromEntries(["settings", "header", "hero"].map((k) => [k, read(k)]));
const tFor = (code, overrides = {}) => data.eleventyComputed.t({ ...content, ...overrides, locale: { code } });

test("hero images, interval and logo sizes are shared: every language reads them from English", () => {
  const hero = structuredClone(content.hero);
  hero.ru.images = [{ image: "/images/uploads/other.jpg", alt: { en: "x" } }];
  hero.ru.interval = 99;
  const header = structuredClone(content.header);
  header.et.logoSizePhone = "50";
  for (const code of ["en", "et", "ru"]) {
    const t = tFor(code, { hero, header });
    assert.deepEqual(t.hero.images, content.hero.en.images, code);
    assert.equal(t.hero.interval, content.hero.en.interval, code);
    assert.equal(t.header.logoSizePhone, content.header.en.logoSizePhone, code);
  }
});

test("hero content has 1–8 images, each with a photo and alt text in every language", () => {
  const { images, interval } = content.hero.en;
  assert.ok(images.length >= 1 && images.length <= 8);
  for (const item of images) {
    assert.ok(fs.existsSync(item.image.replace(/^\//, "")), item.image);
    for (const code of ["en", "et", "ru"]) assert.ok(item.alt[code], `${item.image} alt ${code}`);
  }
  assert.ok(interval >= 2 && interval <= 30);
});

const readPrint = (name) => JSON.parse(fs.readFileSync(`content/print/${name}.json`, "utf8"));
const printData = pageData("print");
const landingData = pageData("landing");

test("page URLs: landing at /, sides under /motorsport/ and /print-install/, per language", () => {
  assert.equal(pageUrl("landing", "en"), "/");
  assert.equal(pageUrl("landing", "et"), "/et/");
  assert.equal(pageUrl("motorsport", "en"), "/motorsport/");
  assert.equal(pageUrl("motorsport", "ru"), "/ru/motorsport/");
  assert.equal(pageUrl("print", "en"), "/print-install/");
  assert.equal(pageUrl("print", "et"), "/et/print-install/");
});

test("print side reads content/print, motorsport side reads content/; brand name and address are shared", () => {
  const ctx = { ...content, print: { header: readPrint("header"), settings: readPrint("settings"), work: readPrint("work") } };
  const tm = data.eleventyComputed.t({ ...ctx, locale: { code: "et" } });
  const tp = printData.eleventyComputed.t({ ...ctx, locale: { code: "et" } });
  assert.equal(tp.header.switchLabel, "Motorsport →");
  assert.equal(tm.header.switchLabel, "Trükk ja paigaldus →");
  assert.equal(tp.settings.siteName, tm.settings.siteName);
  assert.equal(tp.settings.siteUrl, tm.settings.siteUrl);
  assert.notEqual(tp.settings.siteTitle, tm.settings.siteTitle);
});

test("every portfolio category has a display style; photo grids hold at most 10 photos; Livery design stays cards", () => {
  for (const file of [read("work"), readPrint("work")]) {
    const { categories, projects } = file.en;
    const byId = Object.fromEntries(categories.map((c) => [c.id, c]));
    assert.equal(byId.wraps.display, "cards");
    for (const id of ["graphics", "helmets", "fleet", "shirt"]) assert.equal(byId[id].display, "grid", id);
    for (const c of categories) {
      assert.ok(["cards", "grid"].includes(c.display), c.id);
      if (c.display === "grid") {
        assert.ok((c.photos || []).length <= 10, c.id);
        for (const p of c.photos || []) assert.ok(fs.existsSync(p.image.replace(/^\//, "")), p.image);
      }
    }
    // Projects only belong to card categories; their photos were moved into the grids.
    for (const p of projects) assert.equal(byId[p.category]?.display, "cards", p.title);
    assert.ok(!("allLabel" in file.en));
  }
  assert.equal(read("work").en.categories.find((c) => c.id === "graphics").photos.length, 2);
});

test("landing page content has photos, logos and per-language labels for both sides", () => {
  const landing = read("landing");
  for (const key of ["motorsportPhoto", "motorsportLogo", "printPhoto", "printLogo"]) {
    assert.ok(fs.existsSync(landing.en[key].replace(/^\//, "")), key);
  }
  for (const code of ["en", "et", "ru"]) {
    const t = landingData.eleventyComputed.t({ ...content, landing, locale: { code } });
    for (const key of ["motorsportLabel", "motorsportLink", "printLabel", "printLink", "heading", "siteTitle"]) assert.ok(t.landing[key], `${code} ${key}`);
    assert.equal(t.landing.printPhoto, landing.en.printPhoto);
  }
});
