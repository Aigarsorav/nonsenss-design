import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import data from "../src/index.11tydata.js";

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
