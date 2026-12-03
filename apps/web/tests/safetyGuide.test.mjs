// SAFE-WEB-1..4 (stage 26b, D180): the safety guide on the website says what the app's guide
// says (D140), in English and in Hindi, with the same helplines, and links only their numbers
// and the cyber crime portal.
import assert from "node:assert/strict";
import { test } from "node:test";

import { en as app } from "../../mobile/src/i18n/en.ts";
import { HOME } from "../lib/i18n/index.ts";
import { EMERGENCY, linkPieces, PORTAL, SAFETY_PATH, safetyGuide } from "../lib/safetyGuide.ts";

const en = safetyGuide("en");
const hi = safetyGuide("hi");
const guide = app.safetyGuide;
/** The app speaks from inside itself ("someone you met here"); the website names the app. */
const forWeb = (s) => s.replace(/\bhere\b/g, "in the app");

test("SAFE-WEB-1: the English guide is the app's, with 'here' said as 'in the app'", () => {
  assert.equal(en.title, guide.title);
  assert.equal(en.intro, guide.intro);
  assert.equal(`${en.danger.lead} ${en.danger.before}${EMERGENCY}${en.danger.after}`, guide.danger);
  assert.deepEqual(
    en.sections,
    guide.sections.map((s) => ({ title: s.title, points: s.points.map(forWeb) })),
  );
  assert.equal(en.helplines.title, guide.helplines.title);
  assert.equal(en.helplines.intro, guide.helplines.intro);
  assert.equal(en.helplines.checked, guide.helplines.checked);
  // The app follows 1930's words with the portal's link; the website names it in them.
  const withPortal = guide.helplines.items.map((h) =>
    h.number === "1930" ? { ...h, about: h.about.replace(/\.$/, `, ${PORTAL.host}.`) } : h,
  );
  assert.deepEqual(en.helplines.items, withPortal);
  for (const s of en.sections.flatMap((x) => x.points)) assert.doesNotMatch(s, /\bhere\b/, s);
});

test("SAFE-WEB-2: the Hindi guide has the same shape and the same helplines; every number in either is one of them", () => {
  assert.equal(hi.lang, "hi");
  assert.deepEqual(
    hi.sections.map((s) => s.points.length),
    en.sections.map((s) => s.points.length),
  );
  assert.deepEqual(
    hi.helplines.items.map((h) => h.number),
    en.helplines.items.map((h) => h.number),
  );
  const numbers = new Set(en.helplines.items.map((h) => h.number));
  assert.ok(numbers.has(EMERGENCY));
  for (const g of [en, hi]) {
    const words = [
      g.danger.before,
      g.danger.after,
      ...g.sections.flatMap((s) => s.points),
      ...g.helplines.items.map((h) => h.about),
    ];
    for (const w of words) {
      for (const n of w.match(/\d{3,}/g) ?? []) assert.ok(numbers.has(n), `${n} in "${w}" isn't a listed helpline`);
    }
    // Both name the portal where the English does.
    assert.equal(words.filter((w) => w.includes(PORTAL.host)).length, 2, g.lang);
  }
  // The 18 in "under 18" is an age, not a number to call.
  assert.ok(en.sections.some((s) => s.points.some((p) => p.includes("under 18"))));
});

test("SAFE-WEB-3: the Hindi page is in Hindi: Latin letters only in the app's own labels, the portal and payment terms", () => {
  const allowed = new Set(["UPI", "PIN", "OTP", "QR", "More", "options", "Safety", "You", "cybercrime", "gov", "in"]);
  const words = [
    hi.meta.title, hi.meta.description, hi.skip, hi.badge, hi.title, hi.intro, hi.danger.lead, hi.danger.before,
    hi.danger.after, ...hi.sections.flatMap((s) => [s.title, ...s.points]), hi.helplines.title, hi.helplines.intro,
    ...hi.helplines.items.flatMap((h) => [h.name, h.about]), hi.helplines.checked, hi.inApp, hi.footer.complaints,
    hi.footer.note,
  ]; // prettier-ignore
  for (const w of words) {
    for (const latin of w.match(/[A-Za-z]+/g) ?? []) assert.ok(allowed.has(latin), `"${latin}" in "${w}"`);
  }
  // Each guide leads to the other, named in its own language, and home to its own landing page.
  assert.deepEqual(en.other, { lang: "hi", name: "हिन्दी", href: SAFETY_PATH.hi });
  assert.deepEqual(hi.other, { lang: "en", name: "English", href: SAFETY_PATH.en });
  assert.deepEqual(SAFETY_PATH, { en: "/safety", hi: `${HOME.hi}/safety` });
});

test("SAFE-WEB-4: the helplines' numbers become phone links and the portal a link; nothing else changes", () => {
  const numbers = en.helplines.items.map((h) => h.number);
  for (const g of [en, hi]) {
    for (const text of [...g.sections.flatMap((s) => s.points), ...g.helplines.items.map((h) => h.about)]) {
      const pieces = linkPieces(text, numbers);
      assert.equal(pieces.map((p) => p.text).join(""), text);
      for (const p of pieces) {
        if (p.tel) assert.ok(numbers.includes(p.tel) && p.text === p.tel);
        if (p.href) assert.deepEqual(p, { text: PORTAL.host, href: PORTAL.url });
      }
    }
  }
  const sextortion = en.sections[2].points[2];
  assert.deepEqual(
    linkPieces(sextortion, numbers).filter((p) => p.tel || p.href).map((p) => p.text),
    [PORTAL.host, "1930"],
  );
  // Not inside other numbers or words, and an age is never a number to call.
  assert.deepEqual(linkPieces("call 19300 or 11930, 112x, under 18", numbers), [{ text: "call 19300 or 11930, 112x, under 18" }]);
  assert.deepEqual(linkPieces("112.", numbers), [{ text: "112", tel: "112" }, { text: "." }]);
});
