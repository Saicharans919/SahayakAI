// Focused parity check: browser UI over actual source assets, not native WebView.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createHash } = require('node:crypto');
const { createRequire } = require('node:module');
const root = path.resolve(__dirname, '../../..');
const read = file => fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
const fixturePath = path.join(root, 'contracts/blueprint-v3/fixtures/home_idli.v1.json');
const fixtureBytes = fs.readFileSync(fixturePath);
const f = JSON.parse(read(fixturePath));
const fixtureHash = createHash('sha256').update(fixtureBytes).digest('hex');
const web = path.join(root, 'frontend/blueprint-v3');
const android = path.join(root, 'android/src/main/web');
const dep = createRequire(path.join(root, 'frontend/package.json'));
const { chromium } = dep('playwright');
const { messages } = require(path.join(android, 'journey.js'));
const locales = ['te', 'hi', 'en'];
const canon = id => {
  const match = f.cases.filter(c => c.id === id);
  assert.equal(match.length, 1, id);
  return match[0].expect;
};
const start = canon('guest_start'), adjust = canon('reserve_correction');
const reset = canon('reset_bill_budget'), warn = canon('bill_warning');
const correction = canon('receipt_correction'), cancel = canon('cancel_bill');

function projection(name, prefix) {
  const raw = read(path.join(web, name)).trimEnd();
  assert(raw.startsWith(prefix) && raw.endsWith(';'), name);
  return JSON.parse(raw.slice(prefix.length, -1));
}
// Compare JSON values; byte equality between different representations is not expected.
const { child_learning, cases, ...adult } = f;
assert.equal(f.provenance.kind, 'synthetic_fixture');
assert.deepEqual(projection('adult-data.js', 'const FIXTURE = '), adult);
assert.deepEqual(projection('lesson-data.js', 'const LESSON = '), child_learning);
const original = [f.money.total_paise, reset.reserve_paise, start.available_paise];
const corrected = [f.money.total_paise, adjust.reserve_paise, adjust.available_paise];
const bill = [warn.bill_paise, warn.available_paise, warn.gap_paise];
const correctedBill = [warn.bill_paise, adjust.available_paise, f.bill.gap_after_reserve_correction_paise];
const badTotal = f.bill.ocr_rehearsal.reported_sum_paise;
assert.equal(reset.available_paise, start.available_paise);
assert.equal(original[0] - original[1], original[2]);
assert.equal(corrected[0] - corrected[1], corrected[2]);
assert.equal(bill[0] - bill[1], bill[2]);
assert.equal(correctedBill[0] - correctedBill[1], correctedBill[2]);
assert.equal(badTotal - correction.misread_unit_paise + correction.actual_unit_paise, correction.corrected_total_paise);
assert.equal(correction.corrected_total_paise, bill[0]);
assert.equal(correction.gap_paise, bill[2]);
assert.deepEqual([cancel.records_added, cancel.queued_writes, cancel.unchanged_cashbook], [0, 0, true]);

// Match explicit currency markers, not amounts embedded in paragraphs or translations.
function amounts(text) {
  return [...text.matchAll(/\u20B9\s*([\d,]+)(?:\.(\d{1,2})(?!\d))?/gu)].map(([, whole, fraction = '']) => (
    Number(whole.replaceAll(',', '')) * 100 + Number(fraction.padEnd(2, '0'))
  ));
}

async function webTrace(browser, lang, width) {
  const ctx = await browser.newContext({ offline: true, viewport: { width, height: 800 }, serviceWorkers: 'block' });
  const net = [], errors = [];
  try {
    const page = await ctx.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', e => errors.push(e.message));
    ctx.on('request', r => { if (!r.url().startsWith(pathToFileURL(web + path.sep).href)) net.push(r.method()); });
    await ctx.route(/^https?:|^wss?:/i, route => route.abort());
    await page.goto(pathToFileURL(path.join(web, 'index.html')).href);
    await page.locator('#lang').selectOption(lang);
    const button = key => page.locator('[data-do="' + key + '"]:visible').first();
    const click = key => button(key).click();
    await click('start');
    await button('correct').waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'), lang);
    const screen = page.locator('main article');
    const rows = async () => amounts((await screen.locator('.row strong').allTextContents()).join('\n'));
    const statement = async () => {
      const v = await rows();
      const end = f.bill.rows.length;
      assert.equal(v.length, end + 3);
      assert.equal(v[end], warn.bill_paise, 'web printed total');
      const gap = amounts(await screen.locator('.callout.warn').last().innerText());
      assert.equal(gap.length, 1);
      return [v[end + 1], v[end + 2], gap[0]];
    };
    const go = async id => {
      const mobile = page.locator('#mobilePage');
      if (await mobile.isVisible()) await mobile.selectOption(id);
      else await click('page:' + id);
    };
    const trace = { original: await rows() };
    await click('correct');
    trace.corrected = await rows();
    await go('bill');
    trace.correctedBill = await statement();
    await go('cash');
    await click('baseline');
    trace.restored = await rows();
    await go('bill');
    trace.bill = await statement();
    await click('misread');
    const p = screen.locator('#pack');
    const misread = [Number(await p.inputValue()) * 100, ...(await statement())];
    assert.deepEqual(misread, [correction.misread_unit_paise, badTotal, warn.available_paise, badTotal - warn.available_paise]);
    await p.fill(String(correction.actual_unit_paise / 100));
    await click('recalc');
    trace.repairedBill = await statement();
    await click('cancel');
    assert.equal(await p.count(), 0);
    assert.equal(await screen.locator('.callout').innerText(), await page.evaluate(() => local('cancelled')));
    await click('retry');
    trace.afterCancelBill = await statement();
    await go('cash');
    trace.afterCancelBudget = await rows();
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
    assert.deepEqual(errors, []);
    assert.deepEqual(net, []);
    return { dimensions: { width, height: 800 }, trace, misread };
  } finally {
    await ctx.close();
  }
}

const assetOrigin = 'https://appassets.androidplatform.net';
const assetRoutes = new Map([
  ['/index.html', ['text/html', fs.readFileSync(path.join(android, 'index.html'))]],
  ['/journey.css', ['text/css', fs.readFileSync(path.join(android, 'journey.css'))]],
  ['/journey.js', ['text/javascript', fs.readFileSync(path.join(android, 'journey.js'))]],
  ['/home_idli.v1.json', ['application/json', fixtureBytes]]
]);
async function androidTrace(browser, lang, width) {
  const ctx = await browser.newContext({ offline: true, viewport: { width, height: 800 }, serviceWorkers: 'block' });
  const blocked = [], seen = [], errors = [];
  try {
    // No listener/server/DNS: intercept the native asset origin and fulfill only these exact local files.
    await ctx.route('**/*', route => {
      const req = route.request(), u = new URL(req.url());
      const item = assetRoutes.get(u.pathname);
      if (req.method() !== 'GET' || u.origin !== assetOrigin || u.search || !item) {
        blocked.push(req.method() + ' ' + u.origin + u.pathname);
        return route.abort();
      }
      seen.push(u.pathname);
      return route.fulfill({ status: 200, contentType: item[0] + '; charset=utf-8', body: item[1] });
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(assetOrigin + '/index.html#' + lang);
    const msg = key => messages[key][locales.indexOf(lang)];
    const button = key => page.getByRole('button', { name: msg(key), exact: true });
    const click = key => button(key).click();
    await button('region').waitFor();
    assert.equal(await page.locator('html').getAttribute('lang'), lang);
    const screen = page.locator('main article');
    const rows = async () => amounts(await screen.innerText());
    const statement = async () => {
      const v = await rows();
      assert.equal(v.length, f.bill.rows.length + 3);
      return v.slice(f.bill.rows.length);
    };
    const goBill = async () => {
      await click('region');
      await click('unknown');
      await click('showbill');
    };
    const trace = { original: await rows() };
    await click('change');
    trace.corrected = await rows();
    await goBill();
    trace.correctedBill = await statement();
    await click('back');
    await click('back');
    await click('back');
    await click('original');
    trace.restored = await rows();
    await goBill();
    trace.bill = await statement();
    await click('checkRead');
    const misread = await rows();
    assert.deepEqual(misread, [correction.misread_unit_paise, correction.actual_unit_paise]);
    await click('repair');
    trace.repairedBill = await statement();
    await click('cancel');
    assert(await page.getByText(msg('nothing'), { exact: true }).isVisible());
    assert.deepEqual(await rows(), []);
    await click('retry');
    trace.afterCancelBudget = await rows();
    await goBill();
    trace.afterCancelBill = await statement();
    assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0, 0]);
    assert.deepEqual(errors, []);
    assert.deepEqual(blocked, []);
    assert.deepEqual(seen.sort(), [...assetRoutes.keys()].sort());
    return { dimensions: { width, height: 800 }, trace, misread };
  } finally {
    await ctx.close();
  }
}

const expected = { original, corrected, correctedBill, restored: original, bill, repairedBill: bill, afterCancelBudget: original, afterCancelBill: bill };
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const results = [];
    for (const [lang, width] of [['te', 1366], ['te', 360], ['hi', 390], ['en', 1280]]) {
      const w = await webTrace(browser, lang, width);
      const a = await androidTrace(browser, lang, width);
      assert.deepEqual(w.trace, expected, 'web result for '+lang+' '+width);
      assert.deepEqual(a.trace, expected, 'Android asset result for '+lang+' '+width);
      results.push({ locale: lang, ...w.dimensions, web: w.trace, androidAssets: a.trace,
        mismatchedBill: { webPaise: w.misread, androidUnitPricesPaise: a.misread } });
    }
    console.log(JSON.stringify({ result: 'passed', browser: 'Chrome ' + browser.version(),
      fixtureId: f.id, fixtureSha256: fixtureHash, browserRuns: results.length * 2,
      webRuntime: 'local file URL; fresh offline context', androidRuntime: 'Android web assets in desktop Chrome; fulfilled from memory; not native',
      scope: 'Budget, reserve correction/reset, quote and gap, OCR rehearsal correction, cancellation and retry',
      limitations: ['Android web surface does not print an aggregate during the misread screen',
        'No build/device, native storage/backup, cashbook or server exercised'],
      cases: results }, null, 2));
  } finally {
    await browser.close();
  }
})().catch(e => { console.error(e); process.exitCode = 1; });
