import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import postcss from "postcss";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const markup = app.match(/<header className="daybook-topbar[\s\S]+?<\/header>/)?.[0] ?? "";
const mark = readFileSync(new URL("../components/BrandMark.tsx", import.meta.url), "utf8");
const css = postcss.parse(readFileSync(new URL("./founder-shell-v2.css", import.meta.url), "utf8"));
const header = '.founder-app[data-founder-view="founder-canvas"] > .daybook-topbar';
const narrow = css.nodes.find(rule => rule.type === "atrule" && rule.name === "media" &&
  rule.params.replace(/\s/g, "") === "(max-width:390px)");
const declarations = (selector) => Object.fromEntries(
  (narrow?.nodes ?? []).filter(rule => rule.type === "rule" && rule.selector === selector)
    .flatMap(rule => rule.nodes.filter(node => node.type === "decl").map(({ prop, value }) => [prop, value])),
);

test("the 320px / 200% Canvas header lets its nonshrinking controls reflow", () => {
  // Source-level counterexample, not a rendered measurement. At 32px root text,
  // the untranslated one-row lower bound is already 370px before language/title text.
  assert.match(app, /data-founder-view=\{activeView\}/);
  assert.match(app, /import "\.\/styles\/founder-shell-v2\.css"/);
  assert.match(markup, /<header className="daybook-topbar sticky[^"]*">\s*<div className="[^"]*flex h-14[^"]*gap-2 px-4"/);
  assert.match(markup, /<BrandMark size="sm"/);
  assert.match(mark, /h-10 w-10/);
  assert.match(mark, /shrink-0/);
  assert.match(markup, /<div className="flex shrink-0 items-center gap-1\.5">\s*<button[\s\S]*?data-testid="lang-pill"[\s\S]*?gap-1[^"]*px-3[^"]*"\s*>[\s\S]*?className="h-4 w-4 shrink-0/);
  const minInteractiveWidth = 48;
  const root = 32;
  const oldWidth = 2 * root + root * .5 + root * 2.5 +
    2 * minInteractiveWidth + 2 * root * .375 + 2 * root * .75 + root * .25 + root + 2;
  assert.equal(oldWidth, 370);

  const row = declarations(header + " > div");
  assert.equal(row["flex-wrap"], "wrap", "the old one-row 370px lower bound exceeds 320px");
  assert.equal(row.height, "auto", "wrapped controls must increase the header's height");
  assert.equal(declarations(header).position, "static", "the narrow header cannot cover focused content");
});

test("each narrow Canvas header group fits and the language button keeps a 48px width floor", () => {
  const brand = declarations(header + " > div > button");
  const group = declarations(header + " > div > div");
  const language = declarations(header + ' [data-testid="lang-pill"]');
  const languageLabel = declarations(header + ' [data-testid="lang-pill"] > span');
  assert.equal(brand["min-width"], "48px");
  assert.equal(brand["max-width"], "100%");
  assert.equal(group["max-width"], "100%");
  assert.equal(group["flex-wrap"], "wrap");
  assert.equal(language["min-width"], "48px");
  assert.equal(language["max-width"], "100%");
  assert.equal(languageLabel["overflow-wrap"], "anywhere");
  for (const testId of ["header-privacy-toggle", "header-settings-btn"]) {
    const button = markup.match(new RegExp('data-testid="' + testId + '"[\\s\\S]*?</button>'))?.[0] ?? "";
    assert.ok(button.includes("min-h-[48px]") && button.includes("min-w-[48px]"), testId);
  }
});
