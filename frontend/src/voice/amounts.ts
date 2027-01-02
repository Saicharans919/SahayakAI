import type { Language } from "../i18n";
import { convertIndicDigits, hasAmbiguousDigitScript } from "../features/entries/draft";

/**
 * Deterministic Telugu, Hindi, and English spoken number & amount parser (M5).
 * Supports Indic/ASCII digits (₹120, ౧౨౦, १२०) and natural spoken phrases
 * ("నూట యాభై" -> 150, "నూట ఇరవై" -> 120, "ఆరు వందలు" -> 600,
 *  "डेढ़ सौ" / "एक सौ पचास" -> 150, "एक सौ बीस" -> 120, "one fifty" -> 150).
 */

export function normalizeDigits(input: string): string {
  return convertIndicDigits(input);
}

/** A spoken correction may name two separate, single-script amounts.
 * Check each original numeric token, including grouping and fractional
 * digits, before the generic parser can erase its script distinctions. */
export function hasAmbiguousNumericToken(input: string): boolean {
  return (input.match(/\p{Nd}+(?:[.,]\p{Nd}+)*/gu) ?? []).some(hasAmbiguousDigitScript);
}

const EXACT_SPOKEN_DIGITS=/^(?:[0-9]+|[1-9][0-9]{0,2}(?:,[0-9]{3})+|[1-9][0-9]?(?:,[0-9]{2})+,[0-9]{3})(?:\.[0-9]{1,2})?$/u;
function exactDigitMentions(text:string):number[]|null {
  const chunks=normalizeDigits(text).match(/\d+(?:[.,]\d+)*/gu)??[];
  if(chunks.some(x=>!EXACT_SPOKEN_DIGITS.test(x)))return null;
  const values=chunks.map(x=>Number(x.replace(/,/g,"")));
  if(values.some(x=>!Number.isFinite(x)||x>100_000_000))return null;
  return values.filter(x=>x>0);
}
// Closed Roman Telugu scale phrases. Their complete number/unit boundary
// prevents unrelated words in an item label from becoming currency.
const ROMAN_TELUGU_SCALE=/\b(oka|okati|rendu|moodu|mudu|nalugu|aidu|ayidu|aaru|aru|eedu|edu|enimidi|tommidi|padi)\s+(vandalu|vandala|vanda|velu|vela|veelu|veela)\b/giu;
const ROMAN_TELUGU_COUNTS:Record<string,number>={oka:1,okati:1,rendu:2,moodu:3,mudu:3,nalugu:4,aidu:5,ayidu:5,aaru:6,aru:6,eedu:7,edu:7,enimidi:8,tommidi:9,padi:10};
function romanTeluguMoney(text:string):number|null {
  const matches=[...text.matchAll(ROMAN_TELUGU_SCALE)];
  if(matches.length!==1)return null;
  const [whole,count,scale]=matches[0]!;
  const pure=text.trim().toLowerCase()===whole.toLowerCase();
  if(!pure&&!/\b(?:rupayalu|rupayi|rupees?|rs)\b|₹/iu.test(text))return null;
  const key=scale!.toLowerCase();
  return ROMAN_TELUGU_COUNTS[count!.toLowerCase()]!*(key.startsWith("vanda")?100:1000);
}

const ENGLISH_UNITS: Record<string, number> = {
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
};

const ENGLISH_TENS: Record<string, number> = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
};

const TELUGU_UNITS: Record<string, number> = {
  ఒక: 1,
  ఒకటి: 1,
  రెండు: 2,
  రెండూ: 2,
  మూడు: 3,
  నాలుగు: 4,
  ఐదు: 5,
  ఆరు: 6,
  ఏడు: 7,
  ఎనిమిది: 8,
  తొమ్మిది: 9,
  పది: 10,
  పదకొండు: 11,
  పన్నెండు: 12,
  పదమూడు: 13,
  పధ్నాలుగు: 14,
  పద్నాలుగు: 14,
  పదిహేను: 15,
  పదహారు: 16,
  పదిహేడు: 17,
  పద్దెనిమిది: 18,
  పందొమ్మిది: 19,
};

const TELUGU_TENS: Record<string, number> = {
  ఇరవై: 20,
  ముప్పై: 30,
  నలభై: 40,
  యాభై: 50,
  అరవై: 60,
  డెబ్బై: 70,
  ఎనభై: 80,
  తొంభై: 90,
};

const TELUGU_HUNDRED_COMPOUNDS: Array<[string, number]> = [
  ["నూట యాభై", 150],
  ["నూట ఇరవై", 120],
  ["నూట పది", 110],
  ["వందన్నర", 150],
  ["వెయ్యిన్నర", 1500],
  ["రెండొందల యాభై", 250],
  ["రెండొందలు", 200],
  ["మూడొందలు", 300],
  ["నాలుగొందలు", 400],
  ["ఐదొందలు", 500],
  ["ఆరొందలు", 600],
  ["ఏడొందలు", 700],
  ["ఎనిమిదొందలు", 800],
  ["తొమ్మిదొందలు", 900],
];

const HINDI_NUMBERS: Record<string, number> = {
  शून्य: 0,
  एक: 1,
  दो: 2,
  तीन: 3,
  चार: 4,
  पांच: 5,
  पाँच: 5,
  छह: 6,
  छः: 6,
  छे: 6,
  सात: 7,
  आठ: 8,
  नौ: 9,
  दस: 10,
  ग्यारह: 11,
  बारह: 12,
  तेरह: 13,
  चौदह: 14,
  पंद्रह: 15,
  पन्द्रह: 15,
  सोलह: 16,
  सत्रह: 17,
  अठारह: 18,
  उन्नीस: 19,
  बीस: 20,
  इक्कीस: 21,
  बाईस: 22,
  तेईस: 23,
  चौबीस: 24,
  पच्चीस: 25,
  छब्बीस: 26,
  सत्ताईस: 27,
  अट्ठाईस: 28,
  उनतीस: 29,
  तीस: 30,
  इकतीस: 31,
  बत्तीस: 32,
  तैंतीस: 33,
  चौंतीस: 34,
  पैंतीस: 35,
  छत्तीस: 36,
  सैंतीस: 37,
  अड़तीस: 38,
  उनतालीस: 39,
  चालीस: 40,
  इकतालीस: 41,
  बयालीस: 42,
  तैंतालीस: 43,
  चवालीस: 44,
  पैंतालीस: 45,
  छियालीस: 46,
  सैंतालीस: 47,
  अड़तालीस: 48,
  उनचास: 49,
  पचास: 50,
  इक्यावन: 51,
  बावन: 52,
  तिरेपन: 53,
  चौवन: 54,
  पचपन: 55,
  छप्पन: 56,
  सत्तावन: 57,
  अट्ठावन: 58,
  उनसठ: 59,
  साठ: 60,
  इकसठ: 61,
  बासठ: 62,
  तिरसठ: 63,
  चौंसठ: 64,
  पैंसठ: 65,
  छियासठ: 66,
  सड़सठ: 67,
  अड़सठ: 68,
  उनहत्तर: 69,
  सत्तर: 70,
  इकहत्तर: 71,
  बहत्तर: 72,
  तिहत्तर: 73,
  चौहत्तर: 74,
  पचहत्तर: 75,
  छिहत्तर: 76,
  सत्तत्तर: 77,
  अठहत्तर: 78,
  उनासी: 79,
  अस्सी: 80,
  इक्यासी: 81,
  बयासी: 82,
  तिरासी: 83,
  चौरासी: 84,
  पचासी: 85,
  छियासी: 86,
  सतासी: 87,
  अठासी: 88,
  नवासी: 89,
  नब्बे: 90,
  इक्यानवे: 91,
  बानवे: 92,
  तिरानवे: 93,
  चौरानवे: 94,
  पचानवे: 95,
  छियानवे: 96,
  सत्तानवे: 97,
  अट्ठानवे: 98,
  निन्यानवे: 99,
};

function cleanTokens(raw: string): string[] {
  return normalizeDigits(raw)
    .toLowerCase()
    .replace(/[₹,।.!?;:"'()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

function parseTeluguWords(text: string): number | null {
  const norm = text.replace(/[,।.!?;:"'()₹]/g, " ").replace(/\s+/g, " ").trim();
  const tokens = norm.split(" ").filter(Boolean);

  // Check multi-word compounds first (e.g., నూట యాభై, నూట ఇరవై, వెయ్యిన్నర)
  for (const [phrase, value] of TELUGU_HUNDRED_COMPOUNDS) {
    if (norm.includes(phrase)) {
      return value;
    }
  }

  let total = 0;
  let current = 0;
  let found = false;

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]!;
    if (tok === "నూట") {
      found = true;
      current += 100;
      continue;
    }
    if (tok === "వంద" || tok === "నూరు" || tok === "వందలు" || tok === "వందల") {
      found = true;
      if (current === 0) current = 100;
      else current *= 100;
      continue;
    }
    if (tok === "వెయ్యి" || tok === "వేయి" || tok === "వేలు" || tok === "వేల") {
      found = true;
      if (current === 0) total += 1000;
      else {
        total += current * 1000;
        current = 0;
      }
      continue;
    }
    if (tok in TELUGU_TENS) {
      found = true;
      current += TELUGU_TENS[tok]!;
      continue;
    }
    if (tok in TELUGU_UNITS) {
      found = true;
      current += TELUGU_UNITS[tok]!;
      continue;
    }
    // Check joined tens+units like ఇరవైఐదు
    if (found && current + total > 0) {
      // Stop on unrelated words once a number phrase has ended
      if (tok === "రూపాయలు" || tok === "రూపాయల" || tok === "రూ") {
        break;
      }
    }
  }

  const result = total + current;
  return found && result > 0 ? result : null;
}

function parseHindiWords(text: string): number | null {
  const norm = text
    .replace(/\u095c/g, "ड़")
    .replace(/\u095d/g, "ढ़")
    .replace(/[,।.!?;:"'()₹]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Special common Indian Hindi fraction phrases
  if (/(डेढ़|डेढ)\s*(हजार|हज़ार)/.test(norm)) return 1500;
  if (/(ढाई|ढाइ)\s*(हजार|हज़ार)/.test(norm)) return 2500;
  if (/(डेढ़|डेढ)\s*सौ/.test(norm)) return 150;
  if (/सवा\s*सौ/.test(norm)) return 125;
  if (/सवा\s*(हजार|हज़ार)/.test(norm)) return 1250;
  if (/(ढाई|ढाइ)\s*सौ/.test(norm)) return 250;
  if (/साढ़े\s*दो\s*सौ/.test(norm)) return 250;
  if (/साढ़े\s*तीन\s*सौ/.test(norm)) return 350;
  if (/साढ़े\s*चार\s*सौ/.test(norm)) return 450;
  if (/साढ़े\s*पा[ँं]च\s*सौ/.test(norm)) return 550;
  if (/साढ़े\s*छ[हः]?\s*सौ/.test(norm)) return 650;

  const tokens = norm.split(" ").filter(Boolean);
  let total = 0;
  let current = 0;
  let found = false;

  for (const tok of tokens) {
    if (tok === "सौ") {
      found = true;
      current = current === 0 ? 100 : current * 100;
      continue;
    }
    if (tok === "हजार" || tok === "हज़ार") {
      found = true;
      if (current === 0) {
        total += 1000;
      } else {
        total += current * 1000;
        current = 0;
      }
      continue;
    }
    if (tok in HINDI_NUMBERS) {
      found = true;
      current += HINDI_NUMBERS[tok]!;
      continue;
    }
    if (found && (tok === "रुपये" || tok === "रुपए" || tok === "रुपया" || tok === "रु")) {
      break;
    }
  }

  const result = total + current;
  return found && result > 0 ? result : null;
}

function parseEnglishWords(tokens: string[]): number | null {
  let total = 0;
  let current = 0;
  let found = false;
  let lastWasUnit = false;

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]!;
    if (tok === "and" || tok === "rupees" || tok === "rs") {
      if (tok === "rupees" && found) break;
      continue;
    }
    if (tok === "hundred") {
      found = true;
      current = current === 0 ? 100 : current * 100;
      lastWasUnit = false;
      continue;
    }
    if (tok === "thousand") {
      found = true;
      if (current === 0) total += 1000;
      else {
        total += current * 1000;
        current = 0;
      }
      lastWasUnit = false;
      continue;
    }
    if (tok in ENGLISH_TENS) {
      found = true;
      const val = ENGLISH_TENS[tok]!;
      // Shorthand like "one fifty" -> 150
      if (lastWasUnit && current >= 1 && current <= 9) {
        current = current * 100 + val;
      } else {
        current += val;
      }
      lastWasUnit = false;
      continue;
    }
    if (tok in ENGLISH_UNITS) {
      found = true;
      current += ENGLISH_UNITS[tok]!;
      lastWasUnit = true;
      continue;
    }
    if (found && current + total > 0) {
      break;
    }
  }

  const result = total + current;
  return found && result > 0 ? result : null;
}

/**
 * Extracts a positive rupee amount from text containing ASCII digits, Indic digits,
 * or spoken Telugu/Hindi/English number words.
 */
export function parseSpokenAmount(utterance: string, _language?: Language): number | null {
  if (!utterance || !utterance.trim() || hasAmbiguousNumericToken(utterance)) return null;

  // Validate the entire original numeric token, never its positive prefix.
  const digitValues=exactDigitMentions(utterance);
  if(digitValues===null)return null;
  if(digitValues.length>0)return digitValues[0]!;
  const roman=romanTeluguMoney(utterance);
  if(roman!==null)return roman;

  // 2. Spoken Telugu words
  if (/[\u0C00-\u0C7F]/.test(utterance)) {
    const teVal = parseTeluguWords(utterance);
    if (teVal !== null) return teVal;
  }

  // 3. Spoken Hindi words
  if (/[\u0900-\u097F]/.test(utterance)) {
    const hiVal = parseHindiWords(utterance);
    if (hiVal !== null) return hiVal;
  }

  // 4. Spoken English words (try fallback even if mixed with Indic words)
  const enVal = parseEnglishWords(cleanTokens(utterance));
  if (enVal !== null) return enVal;

  return null;
}

/** A negative-control replacement may use an existing native/English whole
 * number phrase, but not the general substring amount extractor on prose.
 * This is a lexical admission guard; the established parser still owns the
 * amount. Unsupported/ambiguous number sequences require manual review. */
export function parseWholeCorrectionWords(raw: string, language?: Language): number | null {
  const core=raw.trim().replace(/[.!।]$/u, "").trim()
    .replace(/\s+(?:rupees?|rs|రూపాయి|రూపాయలు|రూపాయల|రూ|रुपये|रुपए|रुपया|रु)$/iu, "")
    .toLowerCase().replace(/\s+/gu, " ");
  if(!core||!/^\p{L}[\p{L}\p{M} ]*$/u.test(core))return null;
  const tokens=core.split(" ");
  if(tokens.length>8||tokens.some(word=>ENGLISH_UNITS[word]===0||HINDI_NUMBERS[word]===0||TELUGU_UNITS[word]===0))return null;
  // A zero prefix must not inherit the substring parser's implicit-one
  // scale default ("zero hundred" is not permission to substitute 100).
  // The existing compound parser deliberately recognizes familiar phrases by
  // substring. Never allow one of those phrases plus an extra amount here.
  if(TELUGU_HUNDRED_COMPOUNDS.some(([phrase])=>core.includes(phrase)))
    return TELUGU_HUNDRED_COMPOUNDS.some(([phrase])=>core===phrase)?parseSpokenAmount(core,language):null;
  if(/(?:डेढ़|डेढ|ढाई|ढाइ|सवा|साढ़े|साढे)/u.test(core))
    return /^(?:(?:डेढ़|डेढ|ढाई|ढाइ|सवा) (?:सौ|हजार|हज़ार)|साढ़े (?:दो|तीन|चार|पा[ँं]च|छ[हः]?) सौ)$/u.test(core)?parseSpokenAmount(core,language):null;
  const owns=(values:Record<string,number>,token:string)=>Object.hasOwn(values,token);
  const underHundred=(part:string[],units:Record<string,number>,tens:Record<string,number>)=>
    part.length===1&&(owns(units,part[0]!)||owns(tens,part[0]!)) ||
    part.length===2&&owns(tens,part[0]!)&&owns(units,part[1]!)&&units[part[1]!]!>0&&units[part[1]!]!<10;
  const numberShape=(small:(part:string[])=>boolean,thousands:string[],hundreds:string[],english=false)=>{
    let rest=tokens;let scale=false;
    for(const forms of [thousands,hundreds]){
      const i=rest.findIndex(word=>forms.includes(word));
      if(i<0)continue;
      let prefix=rest.slice(0,i);
      if(english&&scale&&prefix[0]==="and")prefix=prefix.slice(1);
      if((scale&&!prefix.length)||(prefix.length&&!small(prefix)))return false;
      rest=rest.slice(i+1);scale=true;
    }
    if(english&&scale&&rest[0]==="and"){if(rest.length===1)return false;rest=rest.slice(1);}
    return rest.length?small(rest):scale;
  };
  const valid=/^[\p{Script=Telugu}\p{M} ]+$/u.test(core)?
    numberShape(part=>underHundred(part,TELUGU_UNITS,TELUGU_TENS),["వెయ్యి","వేయి","వేలు","వేల"],["నూట","వంద","నూరు","వందలు","వందల"]):
    /^[\p{Script=Devanagari}\p{M} ]+$/u.test(core)?
    numberShape(part=>part.length===1&&owns(HINDI_NUMBERS,part[0]!),["हजार","हज़ार"],["सौ"]):
    numberShape(part=>underHundred(part,ENGLISH_UNITS,ENGLISH_TENS),["thousand"],["hundred"],true);
  return valid?parseSpokenAmount(core,language):null;
}

/** Extracts the last spoken amount when an utterance contains a correction like "not 150, 120". */
export function parseCorrectedAmount(utterance: string, language?: Language): number | null {
  if (hasAmbiguousNumericToken(utterance)) return null;
  const allDigits=exactDigitMentions(utterance);
  if(allDigits===null)return null;

  if (allDigits.length >= 2) {
    return allDigits[allDigits.length - 1] ?? null;
  }
  // If comma-separated correction phrase (e.g. "కాదు, నూట ఇరవై"), parse the part after the comma first
  const segments = utterance.split(/,(?!\d)|;/).map((s) => s.trim()).filter(Boolean);
  if (segments.length >= 2) {
    const tail = parseSpokenAmount(segments[segments.length - 1]!, language);
    if (tail !== null) return tail;
  }
  return parseSpokenAmount(utterance, language);
}

export function extractAllNumericMentions(utterance: string): number[] {
  if (hasAmbiguousNumericToken(utterance)) return [];
  const digits=exactDigitMentions(utterance);
  if(digits===null)return [];
  if (digits.length > 0) return digits;
  const wordVal = parseSpokenAmount(utterance);
  return wordVal !== null ? [wordVal] : [];
}
