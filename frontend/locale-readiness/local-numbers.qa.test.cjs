/* Independent parser QA. This checks typed numbers, not localized UI or voice. */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const file = path.join(__dirname, 'local-numbers.js');
const source = fs.readFileSync(file, 'utf8');
const common = { exports: {} };
vm.compileFunction(source, ['module'], { filename: file })(common);
const local = common.exports;

// Independent fixture alphabet, kept in source as Unicode escapes so the
// verification shell's display encoding cannot turn digits into question marks.
const fixture = {
  as: '\u09e6\u09e7\u09e8\u09e9\u09ea\u09eb\u09ec\u09ed\u09ee\u09ef',
  bn: '\u09e6\u09e7\u09e8\u09e9\u09ea\u09eb\u09ec\u09ed\u09ee\u09ef',
  en: '0123456789',
  gu: '\u0ae6\u0ae7\u0ae8\u0ae9\u0aea\u0aeb\u0aec\u0aed\u0aee\u0aef',
  hi: '\u0966\u0967\u0968\u0969\u096a\u096b\u096c\u096d\u096e\u096f',
  kn: '\u0ce6\u0ce7\u0ce8\u0ce9\u0cea\u0ceb\u0cec\u0ced\u0cee\u0cef',
  ml: '\u0d66\u0d67\u0d68\u0d69\u0d6a\u0d6b\u0d6c\u0d6d\u0d6e\u0d6f',
  mr: '\u0966\u0967\u0968\u0969\u096a\u096b\u096c\u096d\u096e\u096f',
  or: '\u0b66\u0b67\u0b68\u0b69\u0b6a\u0b6b\u0b6c\u0b6d\u0b6e\u0b6f',
  pa: '\u0a66\u0a67\u0a68\u0a69\u0a6a\u0a6b\u0a6c\u0a6d\u0a6e\u0a6f',
  ta: '\u0be6\u0be7\u0be8\u0be9\u0bea\u0beb\u0bec\u0bed\u0bee\u0bef',
  te: '\u0c66\u0c67\u0c68\u0c69\u0c6a\u0c6b\u0c6c\u0c6d\u0c6e\u0c6f',
};
const spell = (digits, text) => text.replace(/[0-9]/g, d => digits[Number(d)]);
const q = (input, locale, options = {}) => local.parseQuantity(input, { locale, ...options });
const p = (input, locale, options = {}) => local.parseRupees(input, { locale, ...options });
const max = Number.MAX_SAFE_INTEGER;
const ok = (record, field, value, note) => assert.deepEqual(record, {status: 'ok', [field]: value, reason: null}, note);
const missing = (record, field) => assert.deepEqual(record, {status: 'missing', [field]: null, reason: 'missing_input'});
const invalid = (record, field, reason, note) => {
  assert.equal(record.status, 'invalid', note);
  assert.equal(record[field], null, note);
  assert.equal(typeof record.reason, 'string');
  if (reason) assert.equal(record.reason, reason, note);
};

for (const [locale, digits] of Object.entries(fixture)) {
  test(locale + ': every digit in its planned script plus ungrouped Latin input', () => {
    for (let i = 0; i <= 9; ++i) {
      ok(q(digits[i], locale, {min: 0, max: 9}), 'value', i);
      ok(q(String(i), locale, {min: 0, max: 9}), 'value', i);
      ok(p(digits[0] + '.' + digits[0] + digits[i], locale), 'paise', i);
    }
    for (const alphabet of new Set([digits, fixture.en])) {
      ok(q(spell(alphabet, '001'), locale), 'value', 1);
      ok(q(spell(alphabet, '500'), locale), 'value', 500);
      invalid(q(spell(alphabet, '501'), locale), 'value', 'outside_limit');
      ok(p(spell(alphabet, '00123.4'), locale), 'paise', 12340);
      ok(p(spell(alphabet, '401.07'), locale), 'paise', 40107);
      invalid(p(spell(alphabet, '401.071'), locale), 'paise', 'too_many_decimal_places');
    }
  });

  test(locale + ': exact upper paise/quantity bounds and no floating-point coercion', () => {
    ok(p(spell(digits, '999999.99'), locale), 'paise', 99999999);
    invalid(p(spell(digits, '1000000.00'), locale), 'paise', 'outside_limit');
    ok(p(spell(digits, '90071992547409.90'), locale, {maxPaise: max}), 'paise', 9007199254740990);
    ok(p(spell(digits, '90071992547409.91'), locale, {maxPaise: max}), 'paise', 9007199254740991);
    invalid(p(spell(digits, '90071992547409.92'), locale, {maxPaise: max}), 'paise', 'unsafe_integer');
    ok(q(spell(digits, '9007199254740991'), locale, {max}), 'value', max);
    invalid(q(spell(digits, '9007199254740992'), locale, {max}), 'value', 'unsafe_integer');
    ok(p(spell(digits, '0.00'), locale, {maxPaise: 0}), 'paise', 0);
    invalid(p(spell(digits, '0.01'), locale, {maxPaise: 0}), 'paise', 'outside_limit');
    invalid(p(spell(digits, '1.01'), locale, {maxPaise: 100}), 'paise', 'outside_limit');
  });

  test(locale + ': known zero stays distinct from missing and other scripts fail closed', () => {
    for (const absent of [undefined, null, '']) {
      missing(q(absent, locale), 'value');
      missing(p(absent, locale), 'paise');
    }
    ok(p(spell(digits, '000.0'), locale), 'paise', 0);
    invalid(q(digits[0], locale), 'value', 'outside_limit');
    ok(q(digits[0], locale, {min: 0, max: 0}), 'value', 0);
    if (locale !== 'en') {
      invalid(q(digits[1] + '2', locale), 'value', 'mixed_digit_scripts');
      invalid(p('12.' + digits[1] + digits[2], locale), 'paise', 'mixed_digit_scripts');
      invalid(p(digits[1] + '.02', locale), 'paise', 'mixed_digit_scripts');
    }
    for (const other of new Set(Object.values(fixture))) {
      if (other === fixture.en || other === digits) continue;
      invalid(q(other[4], locale), 'value', 'character_not_allowed');
      invalid(p(other[4] + '.' + other[2], locale), 'paise', 'character_not_allowed');
    }
  });
}

test('strict rejection never turns punctuation, pasted spaces, symbols or notation into a price', () => {
  const invalidTokens = [
    '1,000', '1,23,456.78', '1 000', '1\u00a0000', '1\u202f000', '1\u2009000',
    '12,34', '1\u066b23', '1\u066c234', '1\uff0e23', '1\u20241',
    '+1', '-1', '\u22121', '(12.34)', '\u20b912.34', '12.34 INR', '12 kg', '2 lakh',
    '1/2', '1\u00bd', '1e2', '1.2e3', '1_000', '0x12', '0b10',
    '12\u200d', '\ufeff12', '12\u2067', '12\u202c', ' 12', '12 ', '12\t', '12\n', ' ',
    '\uff11\uff12.\uff10\uff11', '\u0661\u0662.\u0660\u0661', '\u06f1\u06f2.\u06f0\u06f1',
    '\u{1d7d9}\u{1d7da}', 'NaN', 'Infinity',
  ];
  for (const locale of ['te', 'en', 'or', 'ta', 'bn', 'as']) {
    for (const input of invalidTokens) {
      invalid(p(input, locale), 'paise', undefined, locale + ' must reject ' + JSON.stringify(input));
    }
  }
  invalid(p('\u0bf0', 'ta'), 'paise', 'character_not_allowed');
  invalid(p('\u0d70', 'ml'), 'paise', 'character_not_allowed');
  for (const token of ['.5', '5.', '1..2', '.']) {
    invalid(p(token, 'en'), 'paise', 'invalid_decimal_shape');
  }
  for (const token of ['0.001', '1.005', '1.999', '2.300']) {
    invalid(p(token, 'en'), 'paise', 'too_many_decimal_places');
  }
  invalid(q('1.0', 'en'), 'value', 'quantity_must_be_whole');
});

test('unknown locale, values that are not raw text and bad configured bounds never silently default', () => {
  assert.deepEqual([...local.localeCodes], Object.keys(fixture));
  for (const locale of ['te-IN', 'EN', 'und', 'pa-Arab', '__proto__', 'constructor', '']) {
    invalid(p('1.23', locale), 'paise', 'unsupported_locale');
  }
  for (const value of [0, 1n, false, {}, [], new String('1'), NaN, Infinity]) {
    invalid(p(value, 'en'), 'paise', 'raw_text_required');
    invalid(q(value, 'en'), 'value', 'raw_text_required');
  }
  for (const maxPaise of [null, '100', -1, 0.5, Infinity, max + 1]) {
    invalid(p('0', 'en', {maxPaise}), 'paise', 'invalid_limits');
  }
  invalid(q('1', 'en', {min: 2, max: 1}), 'value', 'invalid_limits');
  invalid(q('1', 'en', {min: 0.5, max: 10}), 'value', 'invalid_limits');
  invalid(p('0'.repeat(33), 'en'), 'paise', 'token_too_long');
  ok(p('0'.repeat(32), 'en'), 'paise', 0);
});

test('classic-browser global matches the CommonJS contract with no DOM or network access', () => {
  const context = vm.createContext(Object.create(null));
  vm.runInContext(source, context, { filename: file });
  const browser = context.LocalNumbers;
  for (const [locale, digits] of Object.entries(fixture)) {
    for (const input of [spell(digits, '12.30'), '012', '', '\u20b912', '12.001']) {
      for (const method of ['parseRupees', 'parseQuantity']) {
        const outcome = browser[method](input, {locale});
        assert.equal(JSON.stringify(outcome), JSON.stringify(local[method](input, {locale})));
        assert(Object.isFrozen(outcome));
      }
    }
  }
});
