import assert from "node:assert/strict";
import fs from "node:fs";

const html = fs.readFileSync(new URL("../index.html",import.meta.url),"utf8");
const css = fs.readFileSync(new URL("../ecosystem.css",import.meta.url),"utf8");
const engine = fs.readFileSync(new URL("../theme-engine.js",import.meta.url),"utf8");
assert.deepEqual([...html.matchAll(/data-theme-option="([^"]+)"/g)].map(match=>match[1]),["original","studio","pro"]);
assert.ok(html.includes('comic-variants.css?v=20261014-de1'));
assert.ok(engine.includes('original: ["sonic-art"'));
assert.ok(engine.includes('root.dataset.comicStyle = "pop"'));
assert.ok(css.includes('[data-design="studio"] .ec-course-list'));
assert.ok(css.includes('[data-design="pro"] .ec-market-grid'));
console.log("Original and exactly two distinct new design systems are selectable.");
