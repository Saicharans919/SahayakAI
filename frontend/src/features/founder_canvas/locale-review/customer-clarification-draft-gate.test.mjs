// Review-only gate for the separate Markdown draft. Never imported by the app.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const pin = "2242ca6d54f3448756cbee915e9de02128ade4d7";
const sourceFile = "frontend/src/features/founder_canvas/business-question-copy.ts";
const draftFile = "docs/blueprint-v3/coverage/FOUNDER_CUSTOMER_CLARIFICATION_NINE_LANGUAGE_DRAFT.md";
const auditedKeys = ["customerClarification", "editQuestion"];
const scripts = Object.freeze({
  as: "Bengali", bn: "Bengali", gu: "Gujarati", kn: "Kannada", ml: "Malayalam",
  mr: "Devanagari", or: "Oriya", pa: "Gurmukhi", ta: "Tamil",
});
const locales = Object.keys(scripts);
const repo = realpathSync(fileURLToPath(new URL("../../../../..", import.meta.url)));
const git = path.join(repo, ".git");
const objects = path.join(git, "objects");
const blankConfig = path.join(git, "clarification-not-a-global-config");

function pinnedCopy() {
  assert.equal(realpathSync(git), git, "Use the approved checkout’s local Git directory");
  assert.equal(realpathSync(objects), objects, "Use local Git objects");
  assert.ok(!existsSync(path.join(git, "commondir")) && !existsSync(path.join(objects, "info", "alternates")));
  assert.ok(!existsSync(blankConfig));
  const env = {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
    GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: blankConfig, GIT_NO_REPLACE_OBJECTS: "1",
    GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0", GIT_OPTIONAL_LOCKS: "0",
  };
  const text = execFileSync("git", ["--no-pager", "--git-dir=" + git, "cat-file", "blob", pin + ":" + sourceFile],
    { cwd: repo, env, encoding: "utf8", maxBuffer: 120_000 });
  const tree = ts.createSourceFile(sourceFile, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
  assert.deepEqual(tree.parseDiagnostics, []);
  assert.equal(tree.statements.length, 1);
  const [statement] = tree.statements;
  assert.ok(ts.isVariableStatement(statement) && statement.modifiers.some(mod => mod.kind === ts.SyntaxKind.ExportKeyword));
  assert.equal(statement.declarationList.declarations.length, 1);
  const [declaration] = statement.declarationList.declarations;
  assert.ok(ts.isIdentifier(declaration.name) && ts.isAsExpression(declaration.initializer));
  assert.equal(declaration.name.text, "businessQuestionCopy");
  assert.ok(ts.isObjectLiteralExpression(declaration.initializer.expression));

  const active = declaration.initializer.expression.properties;
  assert.deepEqual(active.map(property => property.name?.getText(tree)).sort(), ["en", "hi", "te"]);
  const values = new Set();
  for (const block of active) {
    const locale = block.name.getText(tree);
    assert.ok(ts.isPropertyAssignment(block) && ts.isObjectLiteralExpression(block.initializer), locale);
    for (const key of auditedKeys) {
      const properties = block.initializer.properties.filter(property => property.name?.getText(tree) === key);
      assert.equal(properties.length, 1, "Pinned binding: " + locale + "." + key);
      const [property] = properties;
      assert.ok(ts.isPropertyAssignment(property) && ts.isStringLiteral(property.initializer));
      const value = property.initializer.text.normalize("NFC");
      assert.ok(value && value === value.trim());
      assert.doesNotMatch(value, /[{}$%]/u, "Pinned clarification must not interpolate: " + locale + "." + key);
      values.add(value);
    }
  }
  return values;
}

const activeValues = pinnedCopy();
const draftPath = path.join(repo, draftFile);
assert.equal(realpathSync(draftPath), draftPath, "Use the paired local review-only Markdown, not a linked source");
const draft = readFileSync(draftPath, "utf8").replace(/\r\n/g, "\n");
const headingPattern = /^## /u;
const localeHeading = /^## .+? \(`([a-z]{2})`\)$/u;
const bindingLine = /^- `([A-Za-z][A-Za-z0-9]*)`:(.*)$/u;

function sections(markdown) {
  assert.match(markdown, /\*\*Unreviewed translation drafts only\.\*\*/u);
  assert.ok(markdown.includes(pin), "Draft must declare the audited source pin");
  const lines = markdown.split("\n");
  const headings = lines.flatMap((line, index) => headingPattern.test(line) ? [{ line, index }] : []);
  assert.equal(headings.length, 10, "Exactly nine locale sections and one review section");
  assert.equal(headings.at(-1).line, "## Checks before any locale integration");
  const sections = headings.slice(0, -1).map(({ line, index }, i) => {
    const match = localeHeading.exec(line);
    assert.ok(match, "Malformed locale heading: " + line);
    return { locale: match[1], start: index + 1, end: headings[i + 1].index };
  });
  assert.deepEqual(sections.map(item => item.locale), locales, "No missing, extra, duplicate or substituted locale");
  return { lines, sections };
}

function gate(markdown) {
  const { lines, sections: parts } = sections(markdown);
  const seen = new Map();
  for (const { locale, start, end } of parts) {
    const localeScript = new RegExp("^\\p{Script=" + scripts[locale] + "}$", "u");
    const entries = new Map();
    for (const line of lines.slice(start, end)) {
      if (!line.startsWith("- `")) continue;
      const match = bindingLine.exec(line);
      assert.ok(match, locale + " has a malformed binding line");
      const [, key, raw] = match;
      const id = locale + "." + key;
      assert.ok(auditedKeys.includes(key), id + " is not a pinned key");
      assert.ok(!entries.has(key), id + " is a duplicate key");
      const value = raw.trim().normalize("NFC");
      assert.ok(value, id + " is empty");
      assert.doesNotMatch(value, /[{}$%<>\p{Number}\p{Cc}\p{Cf}\uFFFD]|https?:|www\.|TODO|TBD/iu, id + " is not plain static copy");
      const letters = [...value].filter(char => /\p{L}/u.test(char));
      assert.ok(letters.length && letters.every(char => localeScript.test(char)), id + " is not written in the expected script");
      entries.set(key, value);
    }
    for (const key of auditedKeys) assert.ok(entries.has(key), locale + "." + key + " is missing");
    for (const [key, value] of entries) {
      const id = locale + "." + key;
      assert.ok(!activeValues.has(value), id + " borrows active copy");
      assert.ok(!seen.has(value), id + " duplicates text from " + seen.get(value));
      seen.set(value, id);
    }
  }
  return seen.size;
}

function mutate(markdown, locale, key, replace) {
  const { lines, sections: parts } = sections(markdown);
  const { start, end } = parts.find(part => part.locale === locale);
  const index = lines.findIndex((line, i) => i >= start && i < end && bindingLine.exec(line)?.[1] === key);
  assert.ok(index >= start, locale + "." + key + " missing in fixture setup");
  return [...lines.slice(0, index), ...replace(lines[index], lines.slice(start, end)), ...lines.slice(index + 1)].join("\n");
}

test("pinned active bindings and the independent inactive draft cover exactly nine by two", () => {
  assert.equal(activeValues.size, 6);
  assert.equal(gate(draft), 18);
});

for (const locale of locales) {
  test(locale + ": both bindings fail closed on drop, rename, empty, duplicate key, and copied value", () => {
    for (const [index, key] of auditedKeys.entries()) {
      const id = locale + "." + key;
      const error = suffix => new RegExp(id.replace(".", "\\.") + " " + suffix, "u");
      assert.throws(() => gate(mutate(draft, locale, key, () => [])), error("is missing"));
      assert.throws(() => gate(mutate(draft, locale, key, line => [line.replace(key, "wrongBinding")])),
        new RegExp(locale + "\\.wrongBinding is not a pinned key", "u"));
      assert.throws(() => gate(mutate(draft, locale, key, line => [line.slice(0, line.indexOf(":") + 1)])), error("is empty"));
      assert.throws(() => gate(mutate(draft, locale, key, line => [line, line])), error("is a duplicate key"));
      const other = auditedKeys[1 - index];
      assert.throws(() => gate(mutate(draft, locale, key, (_, lines) => [
        lines.find(line => bindingLine.exec(line)?.[1] === other).replace(other, key),
      ])), new RegExp(locale + "\\.(?:customerClarification|editQuestion) duplicates text from " + locale + "\\.", "u"));
    }
  });
}

test("same-script cross-locale copy is not fallback and an added locale is rejected", () => {
  const { lines, sections: parts } = sections(draft);
  const asSection = parts.find(part => part.locale === "as");
  const asValue = lines.slice(asSection.start, asSection.end).find(line => bindingLine.exec(line)?.[1] === "editQuestion");
  assert.throws(() => gate(mutate(draft, "bn", "editQuestion", () => [asValue])),
    /bn\.editQuestion duplicates text from as\.editQuestion/u);
  assert.throws(() => gate(draft.replace("## Assamese (`as", "## Assamese (`zz")),
    /No missing, extra, duplicate or substituted locale/u);
});
