// LANG-1..6 (stage 22a, D120; the owner's request): one language per page. English at
// /, Hindi at /hi, never one written beside the other; the two dictionaries match; the
// lines the owner reviewed stay word for word; the way into the app speaks the page's
// language (the join form it replaced was removed when sign-up opened, D133).
// (Node strips the types.)
import assert from "node:assert/strict";
import { test } from "node:test";

import { langForPath, messages } from "../lib/i18n/index.ts";

const en = messages("en");
const hi = messages("hi");
const DEVANAGARI = /[ऀ-ॿ]/;

/** Every string in a dictionary, with its path; functions are called with a sample name. */
function strings(value, path = "") {
  if (typeof value === "string") return [[path, value]];
  if (typeof value === "function") return [[`${path}()`, value("Kinaara")]];
  if (Array.isArray(value)) return value.flatMap((v, i) => strings(v, `${path}[${i}]`));
  if (value && typeof value === "object") return Object.entries(value).flatMap(([k, v]) => strings(v, path ? `${path}.${k}` : k));
  return [];
}

/** The dictionary's shape: its keys, array lengths and flags, without the words. */
function shape(value) {
  if (typeof value === "string" || typeof value === "function") return typeof value;
  if (Array.isArray(value)) return value.map(shape);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, typeof v === "boolean" ? v : shape(v)]));
  return value;
}

test("LANG-1: both dictionaries have the same shape: every word has its translation", () => {
  assert.deepEqual(shape(hi), shape(en));
  assert.equal(en.other.lang, "hi");
  assert.equal(hi.other.lang, "en");
});

test("LANG-2: the English page has no Devanagari but the language option's own name", () => {
  const found = strings(en).filter(([, s]) => DEVANAGARI.test(s));
  assert.deepEqual(found, [["other.name", "हिन्दी"]]);
});

test("LANG-3: every Hindi word is in Devanagari, except the option back to English", () => {
  const latinOnly = strings(hi).filter(([path, s]) => s && !DEVANAGARI.test(s) && path !== "lang" && path !== "other.lang");
  assert.deepEqual(latinOnly, [["other.name", "English"]]);
  for (const [path, s] of strings(hi)) assert.ok(path === "lang" || path === "other.lang" || s.trim().length > 0, path);
});

test("LANG-4: the 16 lines the owner reviewed (2026-11-13) are used word for word", () => {
  // Stations added since (Live, stage 23) were reviewed on 2026-11-19 with the rest; these first 16 keep their order.
  const reviewed = ["दोनों तरफ़ से", "रोज़ 15 तक परिचय", "रोज़ दस लाइक, सबके लिए", "पहले जवाब, फिर और", "सुरक्षा के टूल मुफ़्त", "लेबल पर सिर्फ़ वही, जो हमने जाँचा", "आपकी जगह मोटे तौर पर ही दिखती है", "जब चाहें, छोड़ दें"];
  assert.deepEqual(
    hi.stations.map((s) => s.title).filter((title) => reviewed.includes(title)),
    reviewed,
  );
  assert.deepEqual(
    hi.stations.map((s) => s.title).filter((title) => !reviewed.includes(title)),
    ["या लाइव मिलिए, एक मिनट की कॉल पर"],
  );
  assert.equal(hi.terminus.title, "फिर, बातचीत");
  assert.deepEqual(
    [hi.map.yourLineLong, hi.map.theirsLong, hi.map.yourLine, hi.map.theirs, hi.map.bothWays, hi.join.heading],
    ["आपकी लाइन: आप क्या चाहते हैं", "उनकी लाइन: वे क्या चाहते हैं", "आपकी लाइन", "उनकी", "दोनों तरफ़ से", "अगला स्टेशन: आपका शहर"],
  ); // "वेटलिस्ट की ओर" (towards the waitlist) gave way to sign-up when it opened (D133); the heading's
  // "दिल्ली एनसीआर" became "आपका शहर" across India (D162, hindi-review.md row 71: the owner reviews it before release)
  assert.ok(hi.route.towards);
});

test("LANG-5: only the Hindi pages' own paths are Hindi: the landing page and the safety guide (D180)", () => {
  for (const path of ["/hi", "/hi/", "/hi/safety", "/hi/safety/"]) assert.equal(langForPath(path), "hi", path);
  for (const path of ["/", "/privacy", "/terms", "/safety", "/hi/anything", "/hi/safety/more", "/hindi", "/admin", "/waitlist/confirm"]) {
    assert.equal(langForPath(path), "en", path);
  }
});

test("LANG-6: the way into the app speaks the page's language, and the Hindi page says the app is in English", () => {
  for (const m of [en, hi]) {
    assert.ok(m.start.create && m.start.signIn && m.start.note && m.signIn);
  }
  assert.equal(en.start.create, "Create an account");
  assert.equal(hi.signIn, hi.start.signIn);
  assert.match(hi.start.note, /अंग्रेज़ी/); // the app is in English, and the Hindi page says so
  assert.match(en.start.note, /18/);
  assert.match(hi.start.note, /18/);
});
