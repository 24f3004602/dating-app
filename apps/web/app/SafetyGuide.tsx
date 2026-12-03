import Link from "next/link";
import { Fragment } from "react";

import { BRAND } from "@/lib/config";
import { HOME, type Lang } from "@/lib/i18n";
import { EMERGENCY, linkPieces, safetyGuide } from "@/lib/safetyGuide";

/** Words with the helplines' numbers as phone links and the portal's address as a link. */
function Linked({ text, numbers }: { text: string; numbers: string[] }) {
  return (
    <>
      {linkPieces(text, numbers).map((piece, i) =>
        piece.tel ? (
          <a key={i} href={`tel:${piece.tel}`}>
            {piece.text}
          </a>
        ) : piece.href ? (
          <a key={i} href={piece.href} hrefLang="en">
            {piece.text}
          </a>
        ) : (
          piece.text
        ),
      )}
    </>
  );
}

/**
 * The safety guide (stage 26b, D180), in one language: the app's guide for anyone, with the
 * emergency number first and every helpline's number a phone link (the visitor still presses
 * call). Nothing is fetched, sent or kept. The frame is the documents' (DocumentPage), in the
 * page's own language, with the other language's guide named in itself.
 */
export function SafetyGuidePage({ lang }: { lang: Lang }) {
  const g = safetyGuide(lang);
  const numbers = g.helplines.items.map((h) => h.number);
  const docLang = lang === "en" ? undefined : "en";
  return (
    <>
      <a className="skip" href="#main">
        {g.skip}
      </a>
      <header className="site-header">
        <Link className="brand" href={HOME[lang]}>
          {BRAND}
        </Link>
        <span className="badge highlight">{g.badge}</span>
        <a className="language" href={g.other.href} lang={g.other.lang} hrefLang={g.other.lang}>
          {g.other.name}
        </a>
      </header>
      <main id="main" className="page document">
        <h1>{g.title}</h1>
        <p>{g.intro}</p>
        <p>
          <strong>{g.danger.lead}</strong> {g.danger.before}
          <a href={`tel:${EMERGENCY}`}>{EMERGENCY}</a>
          {g.danger.after}
        </p>
        {g.sections.map((section) => (
          <Fragment key={section.title}>
            <h2>{section.title}</h2>
            <ul>
              {section.points.map((point) => (
                <li key={point}>
                  <Linked text={point} numbers={numbers} />
                </li>
              ))}
            </ul>
          </Fragment>
        ))}
        <h2>{g.helplines.title}</h2>
        <p>{g.helplines.intro}</p>
        <ul>
          {g.helplines.items.map((h) => (
            <li key={h.number}>
              <strong>
                {h.name}: <a href={`tel:${h.number}`}>{h.number}</a>
              </strong>
              <br />
              <Linked text={h.about} numbers={[]} />
            </li>
          ))}
        </ul>
        <p className="caption">{g.helplines.checked}</p>
        <p>{g.inApp}</p>
      </main>
      <footer>
        <p className="caption">
          <Link href="/complaints" hrefLang={docLang}>
            {g.footer.complaints}
          </Link>
          {g.footer.note}
        </p>
      </footer>
    </>
  );
}
