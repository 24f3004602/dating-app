import type { Lang } from "./i18n/types.ts";

/**
 * The safety guide on the website (stage 26b, D180): the app's guide (D140,
 * apps/mobile/src/i18n/en.ts `safetyGuide`) for anyone, signed in or not, in English at /safety
 * and in Hindi at /hi/safety (one language per page, D120). The English points are the app's,
 * with "here" said as "in the app" (SAFE-WEB-1 holds them to the app's words); the Hindi says
 * the same and goes to the owner for review before it ships (replica/launch/hindi-review.md).
 * Both list the same helplines, and every number in the words is one of them (SAFE-WEB-2).
 *
 * The page uses the system's fonts, as the documents do (globals.css), not the landing page's
 * Anek subsets: so its Devanagari isn't in scripts/devanagari-text.txt (WEB-FONT-2 knows).
 */
export type Helpline = { number: string; name: string; about: string };

export type SafetyGuide = {
  lang: Lang;
  meta: { title: string; description: string };
  skip: string;
  badge: string;
  /** The other language's guide, named in itself. */
  other: { lang: Lang; name: string; href: string };
  title: string;
  intro: string;
  /** "In danger right now?", then the words around the emergency number. */
  danger: { lead: string; before: string; after: string };
  sections: { title: string; points: string[] }[];
  helplines: { title: string; intro: string; items: Helpline[]; checked: string };
  /** Where the same guide is in the app (whose labels are in English). */
  inApp: string;
  footer: { complaints: string; note: string };
};

/** The national cyber crime portal, named in the words and linked wherever they name it. */
export const PORTAL = { host: "cybercrime.gov.in", url: "https://cybercrime.gov.in" };

export const EMERGENCY = "112";

export const SAFETY_PATH: Record<Lang, string> = { en: "/safety", hi: "/hi/safety" };

const en: SafetyGuide = {
  lang: "en",
  meta: {
    title: "Safety guide",
    description: "How to look after yourself while you chat, call and meet, and who to call in India.",
  },
  skip: "Skip to content",
  badge: "Test version",
  other: { lang: "hi", name: "हिन्दी", href: SAFETY_PATH.hi },
  title: "Safety guide",
  intro: "How to look after yourself while you chat, call and meet, and where to get help if something goes wrong.",
  danger: { lead: "In danger right now?", before: "Call ", after: ", India's emergency number." },
  sections: [
    {
      title: "Getting to know someone",
      points: [
        "Take your time. Keep chatting in the app until you feel you know them: there's no rush to share your number or move to another app.",
        "We review new photos before anyone sees them, but we can't confirm that they show the person you're talking to.",
        "Keep your home address, workplace and daily routine to yourself until you trust someone.",
        "Take care if someone rushes you to another app, asks early about your money or family, or tells a story that keeps changing.",
      ],
    },
    {
      title: "Money and scams",
      points: [
        "Never send money, gift cards or crypto to someone you met in the app, however urgent the reason: a hospital bill, a parcel stuck at customs, a ticket or a sure investment.",
        "Your UPI PIN is only for paying. Nobody needs it, or an OTP, to send you money.",
        "Don't install an app, share your screen or scan a QR code because someone you met in the app asked you to.",
        "Our team will never ask for your password, a code we've emailed you or your UPI PIN.",
      ],
    },
    {
      title: "On video calls",
      points: [
        "We don't record calls, but the other person could, without you knowing. Don't show or say anything you wouldn't want kept.",
        "Their video stays hidden until you choose to see it. You can end the call, move on or report at any moment, and a report ends the call at once.",
        "If someone threatens to share a recording or photo of you unless you pay, stop replying and don't pay anything, not even a small amount. Keep screenshots, report them in the app, and report it at cybercrime.gov.in or on 1930.",
      ],
    },
    {
      title: "Meeting in person",
      points: [
        "Meet somewhere busy and public, like a café, for the first few dates.",
        "Tell a friend who you're meeting, where and when, and check in with them afterwards.",
        "Get there and back on your own: your own vehicle, the metro or a cab you booked yourself, with the trip shared with a friend.",
        "Keep your phone charged and your drink in sight.",
        "You can leave whenever you want. You don't owe anyone a second date or anything else, and you can say no at any point.",
      ],
    },
    {
      title: "If something goes wrong",
      points: [
        "Block someone and you won't see each other anywhere in the app again; a match between you ends too.",
        "Report anything that worries you, even if you're not sure: at the end of their profile, under More options in a chat, or during a call. Reports are private, and you can follow yours under Safety.",
        "If someone in the app might be under 18, report them.",
        "If you've lost money, call 1930 straight away: the sooner it's reported, the better the chance of stopping it.",
      ],
    },
  ],
  helplines: {
    title: "Who to call",
    intro: "Calls to these numbers are free.",
    items: [
      { number: "112", name: "Emergency", about: "Police, fire or an ambulance, anywhere in India, any time." },
      {
        number: "181",
        name: "Women Helpline",
        about: "Help for women facing violence or harassment, at home or outside, any time. It can connect you to the police, a hospital or legal help.",
      },
      {
        number: "1930",
        name: "Cyber Crime Helpline",
        about: "For money lost to online fraud. Blackmail and other online crimes can be reported on the national portal, cybercrime.gov.in.",
      },
      { number: "14416", name: "Tele MANAS", about: "Someone to talk to if you're upset, anxious or low, any time, in your language." },
    ],
    checked: "Numbers from Government of India sources, checked in November 2026.",
  },
  inApp: "The same guide is in the app, under You, then Safety.",
  footer: { complaints: "Complaints and the grievance officer", note: "" },
};

const hi: SafetyGuide = {
  lang: "hi",
  meta: {
    title: "सुरक्षा गाइड",
    description: "चैट, कॉल और मुलाक़ात के दौरान अपना ध्यान कैसे रखें, और भारत में मदद के लिए किसे कॉल करें।",
  },
  skip: "मुख्य सामग्री पर जाएँ",
  badge: "टेस्ट वर्ज़न",
  other: { lang: "en", name: "English", href: SAFETY_PATH.en },
  title: "सुरक्षा गाइड",
  intro: "चैट, कॉल और मुलाक़ात के दौरान अपना ध्यान कैसे रखें, और कुछ ग़लत हो जाए तो मदद कहाँ से लें।",
  danger: { lead: "अभी ख़तरे में हैं?", before: "", after: " पर कॉल करें, यह भारत का इमरजेंसी नंबर है।" },
  sections: [
    {
      title: "किसी को जानना",
      points: [
        "जल्दी न करें। जब तक आपको न लगे कि आप उन्हें जानते हैं, ऐप में ही चैट करते रहें: अपना नंबर देने या किसी दूसरे ऐप पर जाने की कोई जल्दी नहीं है।",
        "हम हर नई फ़ोटो किसी को दिखने से पहले जाँचते हैं, पर यह पक्का नहीं कर सकते कि फ़ोटो में वही इंसान है, जिससे आप बात कर रहे हैं।",
        "जब तक किसी पर भरोसा न हो जाए, अपने घर का पता, काम की जगह और रोज़ का रूटीन अपने तक ही रखें।",
        "सावधान रहें, अगर कोई आपको जल्दी से किसी दूसरे ऐप पर ले जाना चाहे, शुरू में ही आपके पैसों या परिवार के बारे में पूछे, या उसकी कहानी बार-बार बदलती रहे।",
      ],
    },
    {
      title: "पैसे और धोखाधड़ी",
      points: [
        "ऐप पर मिले किसी इंसान को कभी पैसे, गिफ़्ट कार्ड या क्रिप्टो न भेजें, वजह कितनी भी ज़रूरी लगे: अस्पताल का बिल, कस्टम्स में अटका पार्सल, कोई टिकट या पक्के मुनाफ़े वाला निवेश।",
        "आपका UPI PIN सिर्फ़ पेमेंट करने के लिए है। आपको पैसे भेजने के लिए किसी को न उसकी ज़रूरत होती है, न किसी OTP की।",
        "ऐप पर मिले किसी इंसान के कहने पर कोई ऐप इंस्टॉल न करें, अपनी स्क्रीन शेयर न करें और कोई QR कोड स्कैन न करें।",
        "हमारी टीम आपसे कभी आपका पासवर्ड, ईमेल पर भेजा गया कोड या आपका UPI PIN नहीं माँगेगी।",
      ],
    },
    {
      title: "वीडियो कॉल पर",
      points: [
        "हम कॉल रिकॉर्ड नहीं करते, पर दूसरा इंसान आपको बताए बिना कर सकता है। ऐसा कुछ न दिखाएँ और न कहें, जिसका किसी के पास रह जाना आप न चाहें।",
        "उनका वीडियो तब तक छिपा रहता है, जब तक आप उसे देखना न चुनें। आप किसी भी पल कॉल ख़त्म कर सकते हैं, आगे बढ़ सकते हैं या रिपोर्ट कर सकते हैं, और रिपोर्ट करते ही कॉल उसी पल ख़त्म हो जाती है।",
        "अगर कोई धमकी दे कि पैसे न देने पर वह आपकी रिकॉर्डिंग या फ़ोटो फैला देगा, तो जवाब देना बंद करें और कुछ भी न दें, थोड़ी-सी रक़म भी नहीं। स्क्रीनशॉट सँभालकर रखें, ऐप में उसकी रिपोर्ट करें, और cybercrime.gov.in पर या 1930 पर इसकी शिकायत करें।",
      ],
    },
    {
      title: "आमने-सामने मिलना",
      points: [
        "पहली कुछ डेट्स के लिए किसी भीड़-भाड़ वाली, सार्वजनिक जगह पर मिलें, जैसे कोई कैफ़े।",
        "किसी दोस्त को बताएँ कि आप किससे, कहाँ और कब मिल रहे हैं, और बाद में उन्हें अपनी ख़ैर-ख़बर दें।",
        "आने-जाने का इंतज़ाम खुद करें: अपनी गाड़ी, मेट्रो या खुद बुक की हुई कैब, और सफ़र की जानकारी किसी दोस्त से शेयर करें।",
        "अपना फ़ोन चार्ज रखें और अपनी ड्रिंक पर नज़र रखें।",
        "आप जब चाहें, जा सकते हैं। आप किसी को दूसरी डेट या कुछ और देने के लिए बाध्य नहीं हैं, और किसी भी पल मना कर सकते हैं।",
      ],
    },
    {
      title: "अगर कुछ ग़लत हो जाए",
      points: [
        "किसी को ब्लॉक करने पर आप दोनों ऐप में कहीं भी एक-दूसरे को फिर नहीं दिखेंगे; आपके बीच का मैच भी ख़त्म हो जाता है।",
        "जो भी बात आपको परेशान करे, उसकी रिपोर्ट करें, चाहे आपको पक्का न हो: उनकी प्रोफ़ाइल के आख़िर में, चैट में “More options” के अंदर, या कॉल के दौरान। रिपोर्ट गोपनीय रहती हैं, और अपनी रिपोर्ट का हाल आप “Safety” में देख सकते हैं।",
        "अगर ऐप पर कोई 18 साल से कम उम्र का लगे, तो उसकी रिपोर्ट करें।",
        "अगर आपके पैसे गए हैं, तो तुरंत 1930 पर कॉल करें: जितनी जल्दी शिकायत होगी, पैसे रोकने की उम्मीद उतनी ही ज़्यादा होगी।",
      ],
    },
  ],
  helplines: {
    title: "किसे कॉल करें",
    intro: "इन नंबरों पर कॉल मुफ़्त है।",
    items: [
      { number: "112", name: "इमरजेंसी", about: "पुलिस, फ़ायर ब्रिगेड या एम्बुलेंस, भारत में कहीं भी, किसी भी समय।" },
      {
        number: "181",
        name: "महिला हेल्पलाइन",
        about: "घर में या बाहर हिंसा या उत्पीड़न झेल रही महिलाओं के लिए मदद, किसी भी समय। यह आपको पुलिस, अस्पताल या क़ानूनी मदद से जोड़ सकती है।",
      },
      {
        number: "1930",
        name: "साइबर क्राइम हेल्पलाइन",
        about: "ऑनलाइन धोखाधड़ी में गए पैसों के लिए। ब्लैकमेल और दूसरे ऑनलाइन अपराधों की शिकायत राष्ट्रीय पोर्टल, cybercrime.gov.in पर की जा सकती है।",
      },
      { number: "14416", name: "टेली मानस", about: "अगर आप परेशान, बेचैन या उदास हैं, तो किसी से बात करने के लिए, किसी भी समय, आपकी भाषा में।" },
    ],
    checked: "नंबर भारत सरकार के स्रोतों से हैं, नवंबर 2026 में जाँचे गए।",
  },
  inApp: "यही गाइड ऐप में भी है, अंग्रेज़ी में: “You”, फिर “Safety”।",
  footer: { complaints: "शिकायतें और शिकायत अधिकारी", note: " (अंग्रेज़ी में)" },
};

const ALL: Record<Lang, SafetyGuide> = { en, hi };

/** The guide's words in one language. */
export function safetyGuide(lang: Lang): SafetyGuide {
  return ALL[lang];
}

/** Text split around the helplines' numbers and the portal's address, for linking them. */
export type Piece = { text: string; tel?: string; href?: string };

export function linkPieces(text: string, numbers: readonly string[]): Piece[] {
  const escaped = [PORTAL.host, ...numbers].map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(`(?<![\\w.])(${escaped.join("|")})(?![\\w])`, "g");
  const pieces: Piece[] = [];
  let at = 0;
  for (const m of text.matchAll(pattern)) {
    const found = m[0];
    const start = m.index ?? 0;
    if (start > at) pieces.push({ text: text.slice(at, start) });
    pieces.push(found === PORTAL.host ? { text: found, href: PORTAL.url } : { text: found, tel: found });
    at = start + found.length;
  }
  if (at < text.length) pieces.push({ text: text.slice(at) });
  return pieces;
}
