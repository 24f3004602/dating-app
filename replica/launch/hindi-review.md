# Hindi review sheet: the Hindi landing page

The website now shows one language per page (stage 22a, D120; the owner's request,
2026-11-13): English at `/`, Hindi at `/hi`, each linked from the top band. No Hindi is
written beside the English any more. This sheet lists every Hindi string on the Hindi
page, with the English beside it and where it shows, for a native Hindi speaker to
check before the Hindi page goes live. It is generated from `apps/web/lib/i18n/hi.ts`
and `en.ts`.

**What we'd like checked, line by line:**
- Is it correct, natural Hindi that a 22-34-year-old in Delhi NCR would read without
  stopping? Sign-length for names and labels; plain sentences for the rest.
- Does it say the same thing as the English? A freer wording is fine if it reads better;
  the meaning must not grow: no promises the English doesn't make.
- Tone: calm, plain and polite (आप, never तुम); no slang, no marketing exaggeration.
- Spelling and nukta (ज़, फ़, ड़), and whether an English word (प्रोफ़ाइल, चैट, लाइक, ब्लॉक,
  वेटलिस्ट, अकाउंट) or a Hindi one reads more naturally here.
- The page as a whole: does it read as one voice? Is any Hindi text too small to read
  comfortably on your phone?

**Already reviewed:** the lines you kept on 2026-11-13 are marked OK; some now appear in
two places (the map and the route). **New:** everything else.

**Said to be in English, on purpose:** the app's own labels ("Age declared", "email
verified", quoted as the app shows them), the privacy notice and the terms, and the
emails. The Hindi page names them as English where it links to them.

Write a better version in the last column, or "OK". Leave it empty if unsure.

| # | Hindi | English | Where it shows | Your version or "OK" |
| --- | --- | --- | --- | --- |
| 1 | कम, पर बेहतर परिचय | (the English tab shows only the name) | the browser tab's title | OK (reviewed 2026-11-19) |
| 2 | कम, पर बेहतर परिचय: हर दिन कुछ ऐसे लोग, जो वही चाहते हैं जो आप चाहते हैं। | Fewer, better introductions: a short daily set of people who want what you want. | the page description (search and link previews) | OK (reviewed 2026-11-19) |
| 3 | मुख्य सामग्री पर जाएँ | Skip to content | the skip link (keyboard users) | OK (reviewed 2026-11-19) |
| 4 | अभी शुरू नहीं हुआ | Not open yet | the status plate in the top band | OK (reviewed 2026-11-19) |
| 5 | कम, पर बेहतर परिचय। | Fewer, better introductions. | the main heading | OK (reviewed 2026-11-19) |
| 6 | रोज़ ज़्यादा से ज़्यादा 15 लोग, और सिर्फ़ वहीं, जहाँ आपकी चाहत उनकी चाहत से मेल खाए, दोनों तरफ़ से। | Up to 15 people a day, and only where what you want fits what they want, both ways. | the line under the main heading | OK (reviewed 2026-11-19) |
| 7 | एक रूट मैप: आपकी लाइन और किसी और की लाइन एक इंटरचेंज पर मिलती हैं, सिर्फ़ वहीं जहाँ आप दोनों एक-दूसरे से मेल खाते हों। | A route map: your line and someone else's line meet at one interchange, only where both of you fit. | the map's description for screen readers | OK (reviewed 2026-11-19) |
| 8 | आपकी लाइन | Your line | the phone map's labels | OK (reviewed 2026-11-13) |
| 9 | उनकी | Theirs | the phone map's labels | OK (reviewed 2026-11-13) |
| 10 | आपकी लाइन: आप क्या चाहते हैं | Your line: what you're looking for | the wide map's labels | OK (reviewed 2026-11-13) |
| 11 | उनकी लाइन: वे क्या चाहते हैं | Theirs: what they're looking for | the wide map's labels | OK (reviewed 2026-11-13) |
| 12 | दोनों तरफ़ से | Fit both ways | the label at the interchange (the two rings) | OK (reviewed 2026-11-13) |
| 13 | अगला स्टेशन: दिल्ली एनसीआर | Next stop: Delhi NCR | the heading over the first waitlist form | OK (reviewed 2026-11-13) |
| 14 | वेटलिस्ट में शामिल हों | Join the waitlist | the heading over the last waitlist form | OK (reviewed 2026-11-19) |
| 15 | आपका ईमेल पता | Your email address | the waitlist form | OK (reviewed 2026-11-19) |
| 16 | मेरी उम्र 18 साल या उससे ज़्यादा है | I'm 18 or over | the waitlist form | OK (reviewed 2026-11-19) |
| 17 | पुष्टि के लिए हम आपको एक ईमेल भेजेंगे (अंग्रेज़ी में), फिर बस एक बार, जब Kinaara शुरू होगा। इसके अलावा कुछ नहीं। | We'll email you to confirm, then once when Kinaara opens. Nothing else. | the waitlist form | OK (reviewed 2026-11-19) |
| 18 | गोपनीयता सूचना (अंग्रेज़ी में) | Privacy notice | the waitlist form | OK (reviewed 2026-11-19) |
| 19 | वेटलिस्ट में शामिल हों | Join the waitlist | the waitlist form | OK (reviewed 2026-11-19) |
| 20 | आपको जोड़ रहे हैं… | Adding you… | the waitlist form | OK (reviewed 2026-11-19) |
| 21 | धन्यवाद। अपनी जगह पक्की करने के लिए अपने इनबॉक्स में लिंक देखें; यह लिंक सिर्फ़ एक बार, 7 दिन तक काम करता है (हमारे ईमेल अंग्रेज़ी में होते हैं)। अगर आप पहले ही पुष्टि कर चुके हैं, तो आप लिस्ट में हैं और आपको कुछ और नहीं करना है। | Thanks. Check your inbox for a link to confirm your place; it works once, for 7 days. If you've already confirmed, you're on the list and there's nothing more to do. | the waitlist form's message after joining | OK (reviewed 2026-11-19) |
| 22 | कोई ईमेल पता लिखें, जैसे: name@example.com | Enter an email address, like name@example.com. | a waitlist form message (an error) | OK (reviewed 2026-11-19) |
| 23 | बॉक्स पर टिक करके पुष्टि करें कि आपकी उम्र 18 साल या उससे ज़्यादा है। | Tick the box to confirm you're 18 or over. | a waitlist form message (an error) | OK (reviewed 2026-11-19) |
| 24 | शामिल होने के लिए आपकी उम्र कम से कम 18 साल होनी चाहिए। | You must be 18 or over to join. | a waitlist form message (an error) | OK (reviewed 2026-11-19) |
| 25 | यह पेज पुराना हो गया है। इसे दोबारा लोड करके फिर कोशिश करें। | This page is out of date. Reload it and try again. | a waitlist form message (an error) | OK (reviewed 2026-11-19) |
| 26 | यहाँ से बहुत ज़्यादा कोशिशें हुई हैं। कृपया थोड़ी देर बाद फिर कोशिश करें। | Too many tries from here. Please wait a while and try again. | a waitlist form message (an error) | OK (reviewed 2026-11-19) |
| 27 | अभी हम आपको नहीं जोड़ पाए। कृपया एक मिनट बाद फिर कोशिश करें। | We couldn't add you just now. Please try again in a minute. | a waitlist form message (an error) | OK (reviewed 2026-11-19) |
| 28 | यह कैसे काम करता है, स्टेशन दर स्टेशन | How it works, stop by stop | the heading of the route | OK (reviewed 2026-11-19) |
| 29 | लाइन कैसे पढ़ें | How to read the line | the key's description for screen readers | OK (reviewed 2026-11-19) |
| 30 | आपकी लाइन | Your line | the key beside the route | OK (reviewed 2026-11-13) |
| 31 | उनकी | Theirs | the key beside the route | OK (reviewed 2026-11-13) |
| 32 | इंटरचेंज: आप एक-दूसरे से मेल खाते हैं | Interchange: you fit each other | the key beside the route | OK (reviewed 2026-11-19) |
| 33 | लाइन का आख़िरी स्टेशन | End of the line | the key beside the route | OK (reviewed 2026-11-19) |
| 34 | वेटलिस्ट की ओर | Towards the waitlist | the direction sign to the form | OK (reviewed 2026-11-13) |
| 35 | दोनों तरफ़ से | Fit both ways | a station's name on the route | OK (reviewed 2026-11-13) |
| 36 | आपके इरादे आपकी प्रोफ़ाइल का हिस्सा हैं, और इन्हें भरना ज़रूरी है। कोई आपकी लाइन पर तभी आता है, जब वह आपकी चाहत से मेल खाए और आप उसकी चाहत से: इरादे, पसंद और उम्र, तीनों दोनों तरफ़ से जाँचे जाते हैं। | Your intentions are part of your profile, and they're required. Someone joins your line only if they fit what you want and you fit what they want: intentions, preferences and age, checked both ways. | a station's text on the route | OK (reviewed 2026-11-19) |
| 37 | रोज़ 15 तक परिचय | Up to 15 introductions a day | a station's name on the route | OK (reviewed 2026-11-13) |
| 38 | पूरे दिन वही लोग, हर दिन नए। स्वाइप करने के लिए कोई ढेर नहीं। | The same set all day, a new one each day. No deck to swipe through. | a station's text on the route | OK (reviewed 2026-11-19) |
| 39 | रोज़ दस लाइक, सबके लिए | Ten likes a day, for everyone | a station's name on the route | OK (reviewed 2026-11-13) |
| 40 | हर सदस्य को वही दस मिलते हैं। ज़्यादा लाइक कभी बेचे नहीं जाते। | Every member gets the same ten. More likes are never for sale. | a station's text on the route | OK (reviewed 2026-11-19) |
| 41 | पहले जवाब, फिर और | Answer before you collect more | a station's name on the route | OK (reviewed 2026-11-13) |
| 42 | जब पाँच लोग आपके जवाब का इंतज़ार कर रहे हों, तो नए लाइक तब तक रुके रहते हैं, जब तक आप किसी को जवाब नहीं देते। | When five people are waiting for your reply, new likes pause until you answer someone. | a station's text on the route | OK (reviewed 2026-11-19) |
| 43 | सुरक्षा के टूल मुफ़्त | Safety tools are free | a station's name on the route | OK (reviewed 2026-11-13) |
| 44 | किसी भी प्रोफ़ाइल या चैट से ब्लॉक, रिपोर्ट और अनमैच करें। रिपोर्ट इंसान देखते हैं, और हर फ़ोटो किसी को दिखने से पहले जाँची जाती है। | Block, report and unmatch from any profile or chat. People review reports, and every photo is checked before anyone sees it. | a station's text on the route | OK (reviewed 2026-11-19) |
| 45 | लेबल पर सिर्फ़ वही, जो हमने जाँचा | Labels say only what we checked | a station's name on the route | OK (reviewed 2026-11-13) |
| 46 | “Age declared” (उम्र खुद बताई गई) और “email verified” (ईमेल की पुष्टि हुई), जैसा ऐप में दिखता है: जितना जाँचा गया, ठीक उतना ही, उससे ज़्यादा कभी नहीं। | “Age declared” and “email verified”: exactly what was checked, never more. | a station's text on the route | OK (reviewed 2026-11-19) |
| 47 | आपकी जगह मोटे तौर पर ही दिखती है | Your location stays vague | a station's name on the route | OK (reviewed 2026-11-13) |
| 48 | दूसरों को आपका इलाक़ा और दूरी का एक दायरा दिखता है, आपकी असली जगह कभी नहीं। | Others see your area and a distance range, never where you are. | a station's text on the route | OK (reviewed 2026-11-19) |
| 49 | जब चाहें, छोड़ दें | Leave whenever you like | a station's name on the route | OK (reviewed 2026-11-13) |
| 50 | ऐप में अपना अकाउंट डिलीट करें। आप तुरंत छिप जाते हैं, और 7 दिन बाद सब कुछ मिटा दिया जाता है, सिवाय उन सुरक्षा रिकॉर्ड के, जिनकी सूची गोपनीयता सूचना में है। | Delete your account in the app. You're hidden at once, and everything is deleted after 7 days, apart from the safety records the privacy notice lists. | a station's text on the route | OK (reviewed 2026-11-19) |
| 51 | फिर, बातचीत | Then, a conversation | the last station's name | OK (reviewed 2026-11-13) |
| 52 | चैट तभी खुलती है, जब आप दोनों एक-दूसरे को लाइक करें। लाइन यहीं तक ले जाती है। | Chat opens only when you both like each other. That's where the line leads. | the last station's text | OK (reviewed 2026-11-19) |
| 53 | वीडियो रोकें | Pause video | the button in the top band that pauses the candlelight video | OK (reviewed 2026-11-19) |
| 54 | Kinaara अभी एक अस्थायी नाम है। सिर्फ़ निमंत्रण वाले टेस्ट के लिए: | Kinaara is a working name. For the invite-only test: | the footer | OK (reviewed 2026-11-19) |
| 55 | टेस्टर्स के लिए शर्तें | terms for testers | the footer | OK (reviewed 2026-11-19) |
| 56 | और | and the | the footer | OK (reviewed 2026-11-19) |
| 57 | गोपनीयता सूचना | privacy notice | the footer | OK (reviewed 2026-11-19) |
| 59 | या लाइव मिलिए, एक मिनट की कॉल पर | Or meet live, on a one-minute call | a new station's name on the route (Live, stage 23, 2026-11-18) | OK (reviewed 2026-11-19) |
| 60 | किसी ऐसे इंसान से छोटी वीडियो कॉल, जो आपसे दोनों तरफ़ से मेल खाता हो। पहली पाँच कॉल मुफ़्त हैं, हर कॉल एक मिनट तक, और उनका वीडियो तब तक छिपा रहता है, जब तक आप उसे देखना न चुनें। बाद में आप दोनों एक-दूसरे को लाइक करें, तो मैच। | A short video call with someone who fits you both ways. Your first five calls are free, up to a minute each, and their video stays hidden until you choose to see it. Like each other afterwards and it's a match. | under that station's name (Live, stage 23, 2026-11-18) | OK (reviewed 2026-11-19) |
| 61 | साइन इन करें | Sign in | the sign band, and the second button in both panels (D133, 2026-11-19) | OK (reviewed 2026-11-19) |
| 62 | अकाउंट बनाएँ | Create an account | the first button in both panels (D133) | OK (reviewed 2026-11-19) |
| 63 | जुड़ना मुफ़्त है, 18 साल या उससे ज़्यादा उम्र के लोगों के लिए। यह आपके ब्राउज़र में खुलता है, फ़ोन पर भी और कंप्यूटर पर भी। ऐप अभी अंग्रेज़ी में है। | Free to join, for adults 18 and over. It opens in your browser, on a phone or a computer. (The Hindi adds: the app is in English for now.) | under the buttons (D133) | OK (reviewed 2026-11-19) |
| 64 | अपनी लाइन शुरू करें | Start your line | the heading of the last panel (D133; was the waitlist) | OK (reviewed 2026-11-19) |
| 65 | साइन-अप की ओर | Towards sign-up | the direction sign (D133; was "वेटलिस्ट की ओर") | OK (reviewed 2026-11-19) |
| 66 | Kinaara अभी एक अस्थायी नाम है। टेस्ट के लिए: | Kinaara is a working name. For the test: | the footer (D133; "invite-only" removed) | OK (reviewed 2026-11-19) |
| 67 | , दोनों अंग्रेज़ी में। पूरे दस्तावेज़ बाद में आएँगे। | . Full documents will follow. | the footer (D133; "before any public launch" removed) | OK (reviewed 2026-11-19) |
| 58 | , दोनों अंग्रेज़ी में। किसी भी सार्वजनिक लॉन्च से पहले पूरे दस्तावेज़ आएँगे। | . Full documents will follow before any public launch. | the footer | OK (reviewed 2026-11-19) |
| 68 | शिकायतें और शिकायत अधिकारी | Complaints and the grievance officer | the footer's second line: the link to the complaints page (stage 28d, D155; the IT Rules want it reachable from the home page). शिकायत अधिकारी: the grievance officer | OK (reviewed 2026-11-25) |
| 69 | एंड्रॉयड ऐप | The Android app | the footer's second line: the link to the download page (D154). Or "Android ऐप", in Latin letters? | OK (reviewed 2026-11-25) |
| 70 |  (दोनों पेज अंग्रेज़ी में) | (nothing in English) | after those two links: both pages are in English, as row 67 says of the documents | OK (reviewed 2026-11-25) |
| 71 | अगला स्टेशन: आपका शहर | Next stop: your city | the heading over the first join form, replacing row 13's "Delhi NCR" now that Kinaara is open across India (stage 29a, D162) | OK (reviewed 2026-12-02) |

**New on 2026-12-03 (D180): the home page's footer and the safety guide in Hindi (`/hi/safety`).** The guide says what the app's English guide says; the app's own labels stay in English, in quotes. Numbers are phone links.

| # | Hindi | English | Where it shows | Your version or "OK" |
| --- | --- | --- | --- | --- |
| 72 | सुरक्षा गाइड: सुरक्षित कैसे रहें, और किसे कॉल करें | Safety guide: staying safe, and who to call | the home page's footer: the link to the Hindi safety guide (D180) | waiting for the owner's review |
| 73 | अपना अकाउंट डिलीट करें | Delete your account | the footer's second line: the link to the deletion page, in English (D150, D180) | waiting for the owner's review |
| 74 |  (ये पेज अंग्रेज़ी में हैं) | (nothing in English) | after the three English pages' links; replaces row 70's "(दोनों पेज अंग्रेज़ी में)" now that there are three | waiting for the owner's review |
| 75 | सुरक्षा गाइड | Safety guide | the guide's browser tab and main heading | waiting for the owner's review |
| 76 | चैट, कॉल और मुलाक़ात के दौरान अपना ध्यान कैसे रखें, और भारत में मदद के लिए किसे कॉल करें। | How to look after yourself while you chat, call and meet, and who to call in India. | the guide's description (search results, link previews) | waiting for the owner's review |
| 77 | टेस्ट वर्ज़न | Test version | the badge in the guide's top band | waiting for the owner's review |
| 78 | चैट, कॉल और मुलाक़ात के दौरान अपना ध्यान कैसे रखें, और कुछ ग़लत हो जाए तो मदद कहाँ से लें। | How to look after yourself while you chat, call and meet, and where to get help if something goes wrong. | the guide's first line | waiting for the owner's review |
| 79 | अभी ख़तरे में हैं? 112 पर कॉल करें, यह भारत का इमरजेंसी नंबर है। | In danger right now? Call 112, India's emergency number. | the emergency line, 112 a phone link | waiting for the owner's review |
| 80 | किसी को जानना | Getting to know someone | section 1's heading | waiting for the owner's review |
| 81 | जल्दी न करें। जब तक आपको न लगे कि आप उन्हें जानते हैं, ऐप में ही चैट करते रहें: अपना नंबर देने या किसी दूसरे ऐप पर जाने की कोई जल्दी नहीं है। | Take your time. Keep chatting in the app until you feel you know them: there's no rush to share your number or move to another app. | section 1, point 1 | waiting for the owner's review |
| 82 | हम हर नई फ़ोटो किसी को दिखने से पहले जाँचते हैं, पर यह पक्का नहीं कर सकते कि फ़ोटो में वही इंसान है, जिससे आप बात कर रहे हैं। | We review new photos before anyone sees them, but we can't confirm that they show the person you're talking to. | section 1, point 2 | waiting for the owner's review |
| 83 | जब तक किसी पर भरोसा न हो जाए, अपने घर का पता, काम की जगह और रोज़ का रूटीन अपने तक ही रखें। | Keep your home address, workplace and daily routine to yourself until you trust someone. | section 1, point 3 | waiting for the owner's review |
| 84 | सावधान रहें, अगर कोई आपको जल्दी से किसी दूसरे ऐप पर ले जाना चाहे, शुरू में ही आपके पैसों या परिवार के बारे में पूछे, या उसकी कहानी बार-बार बदलती रहे। | Take care if someone rushes you to another app, asks early about your money or family, or tells a story that keeps changing. | section 1, point 4 | waiting for the owner's review |
| 85 | पैसे और धोखाधड़ी | Money and scams | section 2's heading | waiting for the owner's review |
| 86 | ऐप पर मिले किसी इंसान को कभी पैसे, गिफ़्ट कार्ड या क्रिप्टो न भेजें, वजह कितनी भी ज़रूरी लगे: अस्पताल का बिल, कस्टम्स में अटका पार्सल, कोई टिकट या पक्के मुनाफ़े वाला निवेश। | Never send money, gift cards or crypto to someone you met in the app, however urgent the reason: a hospital bill, a parcel stuck at customs, a ticket or a sure investment. | section 2, point 1 | waiting for the owner's review |
| 87 | आपका UPI PIN सिर्फ़ पेमेंट करने के लिए है। आपको पैसे भेजने के लिए किसी को न उसकी ज़रूरत होती है, न किसी OTP की। | Your UPI PIN is only for paying. Nobody needs it, or an OTP, to send you money. | section 2, point 2 | waiting for the owner's review |
| 88 | ऐप पर मिले किसी इंसान के कहने पर कोई ऐप इंस्टॉल न करें, अपनी स्क्रीन शेयर न करें और कोई QR कोड स्कैन न करें। | Don't install an app, share your screen or scan a QR code because someone you met in the app asked you to. | section 2, point 3 | waiting for the owner's review |
| 89 | हमारी टीम आपसे कभी आपका पासवर्ड, ईमेल पर भेजा गया कोड या आपका UPI PIN नहीं माँगेगी। | Our team will never ask for your password, a code we've emailed you or your UPI PIN. | section 2, point 4 | waiting for the owner's review |
| 90 | वीडियो कॉल पर | On video calls | section 3's heading | waiting for the owner's review |
| 91 | हम कॉल रिकॉर्ड नहीं करते, पर दूसरा इंसान आपको बताए बिना कर सकता है। ऐसा कुछ न दिखाएँ और न कहें, जिसका किसी के पास रह जाना आप न चाहें। | We don't record calls, but the other person could, without you knowing. Don't show or say anything you wouldn't want kept. | section 3, point 1 | waiting for the owner's review |
| 92 | उनका वीडियो तब तक छिपा रहता है, जब तक आप उसे देखना न चुनें। आप किसी भी पल कॉल ख़त्म कर सकते हैं, आगे बढ़ सकते हैं या रिपोर्ट कर सकते हैं, और रिपोर्ट करते ही कॉल उसी पल ख़त्म हो जाती है। | Their video stays hidden until you choose to see it. You can end the call, move on or report at any moment, and a report ends the call at once. | section 3, point 2 | waiting for the owner's review |
| 93 | अगर कोई धमकी दे कि पैसे न देने पर वह आपकी रिकॉर्डिंग या फ़ोटो फैला देगा, तो जवाब देना बंद करें और कुछ भी न दें, थोड़ी-सी रक़म भी नहीं। स्क्रीनशॉट सँभालकर रखें, ऐप में उसकी रिपोर्ट करें, और cybercrime.gov.in पर या 1930 पर इसकी शिकायत करें। | If someone threatens to share a recording or photo of you unless you pay, stop replying and don't pay anything, not even a small amount. Keep screenshots, report them in the app, and report it at cybercrime.gov.in or on 1930. | section 3, point 3 | waiting for the owner's review |
| 94 | आमने-सामने मिलना | Meeting in person | section 4's heading | waiting for the owner's review |
| 95 | पहली कुछ डेट्स के लिए किसी भीड़-भाड़ वाली, सार्वजनिक जगह पर मिलें, जैसे कोई कैफ़े। | Meet somewhere busy and public, like a café, for the first few dates. | section 4, point 1 | waiting for the owner's review |
| 96 | किसी दोस्त को बताएँ कि आप किससे, कहाँ और कब मिल रहे हैं, और बाद में उन्हें अपनी ख़ैर-ख़बर दें। | Tell a friend who you're meeting, where and when, and check in with them afterwards. | section 4, point 2 | waiting for the owner's review |
| 97 | आने-जाने का इंतज़ाम खुद करें: अपनी गाड़ी, मेट्रो या खुद बुक की हुई कैब, और सफ़र की जानकारी किसी दोस्त से शेयर करें। | Get there and back on your own: your own vehicle, the metro or a cab you booked yourself, with the trip shared with a friend. | section 4, point 3 | waiting for the owner's review |
| 98 | अपना फ़ोन चार्ज रखें और अपनी ड्रिंक पर नज़र रखें। | Keep your phone charged and your drink in sight. | section 4, point 4 | waiting for the owner's review |
| 99 | आप जब चाहें, जा सकते हैं। आप किसी को दूसरी डेट या कुछ और देने के लिए बाध्य नहीं हैं, और किसी भी पल मना कर सकते हैं। | You can leave whenever you want. You don't owe anyone a second date or anything else, and you can say no at any point. | section 4, point 5 | waiting for the owner's review |
| 100 | अगर कुछ ग़लत हो जाए | If something goes wrong | section 5's heading | waiting for the owner's review |
| 101 | किसी को ब्लॉक करने पर आप दोनों ऐप में कहीं भी एक-दूसरे को फिर नहीं दिखेंगे; आपके बीच का मैच भी ख़त्म हो जाता है। | Block someone and you won't see each other anywhere in the app again; a match between you ends too. | section 5, point 1 | waiting for the owner's review |
| 102 | जो भी बात आपको परेशान करे, उसकी रिपोर्ट करें, चाहे आपको पक्का न हो: उनकी प्रोफ़ाइल के आख़िर में, चैट में “More options” के अंदर, या कॉल के दौरान। रिपोर्ट गोपनीय रहती हैं, और अपनी रिपोर्ट का हाल आप “Safety” में देख सकते हैं। | Report anything that worries you, even if you're not sure: at the end of their profile, under More options in a chat, or during a call. Reports are private, and you can follow yours under Safety. | section 5, point 2 | waiting for the owner's review |
| 103 | अगर ऐप पर कोई 18 साल से कम उम्र का लगे, तो उसकी रिपोर्ट करें। | If someone in the app might be under 18, report them. | section 5, point 3 | waiting for the owner's review |
| 104 | अगर आपके पैसे गए हैं, तो तुरंत 1930 पर कॉल करें: जितनी जल्दी शिकायत होगी, पैसे रोकने की उम्मीद उतनी ही ज़्यादा होगी। | If you've lost money, call 1930 straight away: the sooner it's reported, the better the chance of stopping it. | section 5, point 4 | waiting for the owner's review |
| 105 | किसे कॉल करें | Who to call | the helplines' heading | waiting for the owner's review |
| 106 | इन नंबरों पर कॉल मुफ़्त है। | Calls to these numbers are free. | under it | waiting for the owner's review |
| 107 | इमरजेंसी | Emergency | the helpline 112's name | waiting for the owner's review |
| 108 | पुलिस, फ़ायर ब्रिगेड या एम्बुलेंस, भारत में कहीं भी, किसी भी समय। | Police, fire or an ambulance, anywhere in India, any time. | what 112 is for | waiting for the owner's review |
| 109 | महिला हेल्पलाइन | Women Helpline | the helpline 181's name | waiting for the owner's review |
| 110 | घर में या बाहर हिंसा या उत्पीड़न झेल रही महिलाओं के लिए मदद, किसी भी समय। यह आपको पुलिस, अस्पताल या क़ानूनी मदद से जोड़ सकती है। | Help for women facing violence or harassment, at home or outside, any time. It can connect you to the police, a hospital or legal help. | what 181 is for | waiting for the owner's review |
| 111 | साइबर क्राइम हेल्पलाइन | Cyber Crime Helpline | the helpline 1930's name | waiting for the owner's review |
| 112 | ऑनलाइन धोखाधड़ी में गए पैसों के लिए। ब्लैकमेल और दूसरे ऑनलाइन अपराधों की शिकायत राष्ट्रीय पोर्टल, cybercrime.gov.in पर की जा सकती है। | For money lost to online fraud. Blackmail and other online crimes can be reported on the national portal, cybercrime.gov.in. | what 1930 is for | waiting for the owner's review |
| 113 | टेली मानस | Tele MANAS | the helpline 14416's name | waiting for the owner's review |
| 114 | अगर आप परेशान, बेचैन या उदास हैं, तो किसी से बात करने के लिए, किसी भी समय, आपकी भाषा में। | Someone to talk to if you're upset, anxious or low, any time, in your language. | what 14416 is for | waiting for the owner's review |
| 115 | नंबर भारत सरकार के स्रोतों से हैं, नवंबर 2026 में जाँचे गए। | Numbers from Government of India sources, checked in November 2026. | under the helplines | waiting for the owner's review |
| 116 | यही गाइड ऐप में भी है, अंग्रेज़ी में: “You”, फिर “Safety”। | The same guide is in the app, under You, then Safety. | the guide's last line: the app's labels quoted in English | waiting for the owner's review |
| 117 |  (अंग्रेज़ी में) | (nothing in English) | after the guide's link to the complaints page (row 68), which is in English | waiting for the owner's review |

**Afterwards (engineering):** corrections go into `apps/web/lib/i18n/hi.ts` (the guide's into `apps/web/lib/safetyGuide.ts`, which uses the system's fonts: no font build); then
`node scripts/devanagari-text.mjs` and `scripts/build_fonts.py` (the Devanagari fonts
hold only the letters the page uses; a test checks); then the website goes live with
the `beta-images` workflow and the owner's go (`deploy.md`).

**History:** 2026-11-13, the first sheet (16 lines beside the English, stage 20d):
the owner, a native Hindi speaker, kept all 16. On 2026-11-19 the owner kept every new line too (42 lines, rows 1-7, 14-29, 32, 33, 36, 38, 40, 42, 44, 46, 48, 50, 52-60), answering "All OK, publish them" with the list in front of them; the Hindi page goes live with the next release. On 2026-11-19, when sign-up opened (D133), seven lines changed or arrived (rows 61-67); rows 14-27 (the waitlist form) and 34 (towards the waitlist) are no longer on the page. The same day the owner asked for no
Hindi beside the English and a language option instead (D120); this sheet replaces it. On 2026-11-24 (stage 28d)
three lines arrived (rows 68-70), to review before the next website release. The owner kept all three on 2026-11-25 ("hindi ok"), with the go to release.
