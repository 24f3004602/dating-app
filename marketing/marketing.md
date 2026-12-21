# Kinaara: the marketing video plan

Written 2026-12-10 for the owner's request: list what members can use, pick the five strongest features, compare
three similar apps, and write a 60-second video script. No code was changed.

**The blanks, filled in:**

- **Target users:** single adults aged 22 to 34 in Indian cities, starting with Delhi NCR, who want something
  serious (marriage or a long-term relationship) and are tired of swiping. This is the launch plan's audience
  (`replica/launch/launch-plan.md`, section 2); the app now covers all of India.
- **Platform:** Instagram Reels (9:16, 60 seconds). Instagram is the launch plan's first channel, and it's free.
- **Competitors:** Hinge and Bumble (the closest in idea: serious dating, prompts, verification, safety) and Aisle
  (an Indian app for people who want to marry).

**How the feature list was made:** from the app's screens (`apps/mobile/app`), all of its words (`apps/mobile/src/i18n/en.ts`),
the server's settings (`apps/api/app/config.py`), the website's pages, the feature matrix (`replica/features.csv`)
and the progress log. That means every screen and setting, not every line of every file.

---

## 1. What a member can use today

"Partly built" means a member can use it, but something is missing. Everything listed works in the web app
(app.kinaara.online) and the Android app unless it says otherwise.

### Getting in

- **Sign up with email:** enter your email, type the one-time code we send, and give your birth date (18+ only).
- **Sign in with Google:** one tap with your Google account instead of a password. *Partly built: it works in the
  Android app; a real sign-in on the web app hasn't been tested yet.*
- **Stay signed in on the web:** or untick "Keep me signed in" on a shared computer.
- **Forgot your password:** reset it with a code sent to your email.
- **Two-step sign-in (optional):** a code from an authenticator app as well as your password, with recovery codes.
- **Sign out everywhere:** ends your sessions on every device at once.
- **App tour:** a short guided tour for new members, shown on screen and read aloud.
- **Use it on any phone:** the web app runs in any browser and can be added to the home screen; the Android app
  downloads from kinaara.online/android. *Partly built: the Android app isn't on Google Play and doesn't update
  itself, and there's no iPhone app (iPhone users use the web app). Since 2026-12-11 the Android app is stopped
  (D197): promote the web app only.*

### Your profile

- **The basics:** name, age (from your birth date), gender, who you're interested in, and a short bio.
- **What you want (required):** marriage, a long-term relationship, or "something serious, still figuring it out".
  It decides who you're introduced to.
- **Prompts:** answer up to 3 questions from a list of 12, so people see your personality.
- **Photos:** 2 to 6, reorder or delete any time; our team checks each one before anyone else sees it; big photos
  shrink on your phone so they upload in seconds.
- **Your area:** tap one of 10 popular cities or search any of 3,697 towns across India. Others see only your area
  and a distance band like "5 to 15 km away", never your exact location.
- **LGBTQ+ labels (optional):** up to 3 from a fixed list, shown on your profile.
- **Blue tick:** take a selfie making the gesture we ask for; our team compares it with your photos and adds the tick.
- **Honest labels:** your profile says "Age declared", "Email verified" or "Identity not checked", never more than
  we actually checked.

### Meeting people

- **Preferences:** choose an age range and how far: within a distance, or anywhere in India.
- **Today's introductions:** up to 15 people a day who want what you want and fit your preferences, and whose
  preferences fit you too; nearer people first; the screen says when your next set arrives.
- **Like or pass:** a like can carry a short note (up to 150 characters) saying what caught your eye. *Partly built:
  the note can't point to a particular photo or prompt yet.*
- **10 likes a day, the same for everyone:** nobody can buy more.
- **Likes:** see everyone who liked you, with their note, for free.
- **It's a match:** when you both say yes, a chat opens.
- **Matches:** your matches, with new-message counts and "Your turn" where they're waiting for you.
- **A fair inbox:** your likes pause while 5 people are waiting for your reply; reply and they come back.

### Chat

- **Messages:** one-to-one chat in real time, with your history on every device. (The app tells members that
  messages aren't end-to-end encrypted.)
- **A kind nudge:** before you send something hurtful, the app asks "Send it anyway?"
- **Scam tip:** when a message mentions money or payments, the person receiving it sees a safety tip (never send
  money, never share an OTP or UPI PIN).

### Live video calls

- **Live:** a short video call with someone new whose preferences fit yours both ways; like each other after the
  call and it's a match.
- **Free calls:** your first 5 calls are free, up to a minute each; with Plus, calls last up to 10 minutes when both
  people have it.
- **Their video stays hidden** until you choose to show it.
- **Controls:** mute, camera off, end, or report (a report ends the call at once).
- **LGBTQ+ space:** members with an LGBTQ+ label can choose to meet only others who chose it.
- **Privacy on calls:** calls go through a relay, so the other person never gets your IP address; calls aren't recorded.
- **Nudity check:** in calls with strangers, the other person's app covers nudity on screen and warns the sender;
  if it happens again, Live pauses for them and our team decides. *Partly built: in tests it caught about half of
  real cases (15 of 27); a person always makes the decision.*
- **No screenshots of calls on Android:** screenshots and screen recordings of a call come out black.

### Kinaara Plus

- **Plus:** ₹299 for 30 days, paid by UPI, never renews by itself; it brings Live calls after the free ones and
  longer calls. It never changes who sees you or how many likes you get. *Partly built: UPI only, and a person
  confirms each payment (usually within a day); no card payments or in-app purchase.*

### Safety

- **Block:** you won't see each other anywhere again; unblock from your list.
- **Unmatch:** end a match; neither of you can message the other.
- **Report:** report a profile, a photo or a message, and follow its status ("Being reviewed", "Action taken").
- **Photo hold:** a report of a sexual or impersonating photo hides that photo at once until our team decides.
- **Safety guide:** advice for chats, money, video calls and meeting in person, with India's helplines (112, 181,
  1930, 14416) one tap from your dialler.
- **Notices from our team:** warnings, changes to the terms, and a rules reminder every 3 months.

### Privacy and control

- **Who can see me:** anyone you might be introduced to, or only people you've liked.
- **Pause:** stop new introductions for a while; your chats keep working.
- **Delete account:** hidden and signed out straight away, everything deleted after 7 days (change your mind
  within 7 days and it's restored).
- **Notification choices:** matches, messages, likes; they never show names or message text. *Partly built: phone
  notifications aren't switched on yet, so nothing is delivered.*

### The website (kinaara.online)

- **Home page in English and Hindi**, leading to the web app.
- **Android download page**, with the file's checksum.
- **Complaints page:** how to complain, and who the grievance officer is.
- **Delete-account page:** how to delete without the app.
- **Terms and privacy notice:** each starts with what changed.
- **Safety guide page:** *built, not live yet; it waits for your review of its Hindi lines.*

### Not built (keep out of the video)

Photos or voice notes in chat, video calls between matches, undoing a pass, Hindi inside the app, phone
notifications, an iPhone app, Google Play, travel mode, ID verification, and ads (built but switched off).

---

## 2. The five strongest features for the video

| # | Feature | Why it's strong |
| --- | --- | --- |
| 1 | **Today's introductions:** a short daily set matched on what you want, both ways | It is the promise in one picture: "fewer, better introductions" answers "tired of swiping?". Bumble sells unlimited swipes with Premium; Kinaara gives everyone a short set chosen for fit. |
| 2 | **See who liked you, free, and 10 likes a day for everyone** | The clearest difference you can prove on screen. Hinge shows free members one like at a time, and Bumble needs Premium to see everyone who liked you (section 3). Simple, true and easy to understand in two seconds. |
| 3 | **Live: a short video call with their video hidden until you choose** | The most visual feature, and unusual: Bumble's calls are only with matches, Hinge's in-app calls aren't confirmed, and I found nothing showing any of the three putting you on a call with someone new who fits. "Hidden until you choose" shows safety and control together. |
| 4 | **The blue tick, checked by a real person** | Fake profiles are the top worry for dating in India (`replica/feedback.md`, H2). A selfie with a gesture checked against the photos makes "real people" visible. |
| 5 | **Safety and privacy, all free:** your area never your exact location, the hurtful-message nudge, block and report | Shows the app is safe for women in particular, which the launch needs (the plan wants 40% women among the first members). A quick montage covers several tools in a few seconds. |

**For the ending, not one of the five:** it works in any phone's browser with nothing to install. Bumble shut its web
version in 2026 and Hinge is app-only (section 3), so "Try it at kinaara.online" is a real advantage and the
natural call to action, especially for iPhone users.

---

## 3. Kinaara compared with Hinge, Bumble and Aisle

Read on 2026-12-10. Hinge's and Bumble's help pages refuse automated downloads (HTTP 403), so their claims come
from a web search's reading of those official pages, each linked below. App Store prices vary with plan length
and platform and may be out of date: check inside the apps before quoting any price in public. **Never name
these apps in the video, captions or ads** (the launch plan's rule: store and trademark rules).

| Feature | Kinaara | Hinge | Bumble | Aisle |
| --- | --- | --- | --- | --- |
| Free to join | Yes | Yes [S2] | Yes [S13] | Yes, free to download [S20] |
| Likes on the free plan | 10 a day, the same for everyone; can't be bought | A daily limit; unlimited with Hinge+ or HingeX [S1]. The number: not confirmed (an old Hinge page said 8) | Limited; unlimited swipes come with Premium [S15]. The number: not confirmed | Limited; unlimited likes come with Aisle Plus [S19]. The number: not confirmed |
| See who liked you | Everyone, with their note, free | Free members see one at a time; all at once with Hinge+ or HingeX [S1] | Premium needed to see everyone who liked you [S12] | Mostly paid, by its store listing and reviews [S20]; current plans: not confirmed |
| Relationship intention | Required, and matched both ways | not confirmed | not confirmed | Built for people who want to marry ("date-to-marry") [S19] |
| A short daily set instead of endless swiping | Up to 15 people a day | not confirmed | No: unlimited swipes are sold with Premium [S15] | not confirmed |
| Profile prompts | Up to 3 from 12 | Yes [S6] | not confirmed | not confirmed |
| Video calls | Live: short calls with new people who fit; 5 free (1 minute), longer with Plus; no calls between matches yet | In-app calls: not confirmed (its safety pages talk about calls "off Hinge") [S7] | Free video and voice calls with matches [S14] | not confirmed |
| Photo verification | Blue tick: a selfie with a gesture, checked by our team | Video selfie with a liveness check; a Face Check scan required for new members [S3][S4] | A real-time selfie in a random pose; a blue badge [S14] | "2-step verification" of every profile [S19]; how it works: not confirmed |
| Ways to start a conversation | A like with an optional note | Likes; 1 free Rose a week [S1] | In matches between a woman and a man, women go first or set an Opening Move [S18]; SuperSwipes [S15] | Invites, limited in number [S19] |
| Limit on chats waiting for your reply | Likes pause at 5 | Your Turn Limits [S5] | not confirmed | not confirmed |
| Pause your profile | Yes | not confirmed | Snooze [S14] | not confirmed |
| Hurtful messages | "Send it anyway?" before sending | Hidden Words filters messages you receive [S11] | not confirmed | not confirmed |
| Exact location hidden | Area and a distance band only | not confirmed | not confirmed | not confirmed |
| Works in a web browser | Yes, and installs to the home screen | App only (iOS and Android) [S8] | Web version shut down in 2026 [S16] | not confirmed |
| In app stores | No: the web app, and an APK from the website | Apple App Store [S9] | Apple App Store [S17] | App Store and Google Play [S19][S20] |
| LGBTQ+ | Optional labels, and an LGBTQ+ space in Live | not confirmed | not confirmed | not confirmed |
| Paid plan in India | Plus: ₹299 for 30 days by UPI, no auto-renewal | The India App Store lists Hinge+ at ₹499-₹899 and HingeX at ₹749-₹2,499, lengths not shown [S9]; press reports ₹1,199 and ₹1,499 a month [S10]; the monthly price: not confirmed | India App Store: Premium ₹279-₹399 for 7 days, ₹799 for 1 month; Boost ₹149; Premium Plus ₹599 for 7 days [S17] | India App Store: Premium ₹249-₹899, lengths not shown; 1 Boost ₹499 [S19]; ₹799 a month per a review site [S21], not confirmed |
| How many people use it | A beta with few members | India is Hinge's second-largest market by downloads [S10] | India numbers: not confirmed | Claims 2.2 million+ "success stories" (its own claim) [S19] |

### Where they are better than Kinaara

- **Many more people.** India is Hinge's second-largest market [S10]. A dating app is only as good as the people
  near you, and Kinaara is a small beta. This is the biggest gap, and the reason for the video.
- **In the app stores, with automatic updates and iPhone apps** [S9][S17][S19][S20]. Kinaara's Android app is
  installed by hand, and iPhone users have the web app only.
- **Instant, automatic verification.** Hinge's video selfie with a liveness check and Bumble's real-time selfie
  [S3][S4][S14] work by themselves; Kinaara's blue tick waits for a person on our team.
- **Calls with your matches.** Bumble has free video and voice calls between matches [S14]; Kinaara's calls are only
  with new people in Live.
- **More ways to stand out:** Hinge's Roses and a free undo of one skip a day [S1], Bumble's Opening Moves and
  SuperSwipes [S15][S18]. Kinaara has a like with a note, and no undo.
- **Filtering what you receive:** Hinge's Hidden Words [S11]. Kinaara nudges the sender instead.
- **Kinaara's own gaps** (no source needed): no phone notifications yet, the app is in English only (the website
  has Hindi), and no photos or voice notes in chat.

### Sources (read 2026-12-10 unless marked)

- [S1] Hinge Help, "Subscription and Purchase Benefits": https://help.hinge.co/hc/en-us/articles/38014282744595-Subscription-and-Purchase-Benefits
- [S2] Hinge Help, "Is Hinge free?": https://help.hinge.co/hc/en-us/articles/360010947994-Is-Hinge-free
- [S3] Hinge Help, "What is Selfie Verification?": https://help.hinge.co/hc/en-us/articles/10303221435539-What-is-Selfie-Verification
- [S4] Hinge Help, "Face Check Scan": https://help.hinge.co/hc/en-us/articles/45715796564243-Face-Check-Scan
- [S5] Hinge Help, "What is Your Turn Limits": https://help.hinge.co/hc/en-us/articles/31662181659027-What-is-Your-Turn-Limits (read for `replica/recon.md`, November 2026)
- [S6] Hinge Help, "How Prompt Feedback Works": https://help.hinge.co/hc/en-us/articles/30558825479315-How-Prompt-Feedback-Works (read for `replica/recon.md`, November 2026)
- [S7] Hinge Help, "Safe Dating Advice": https://help.hinge.co/hc/en-us/articles/360007194774-Safe-Dating-Advice
- [S8] Hinge Help, "What is Hinge?": https://help.hinge.co/hc/en-us/articles/26845979318803-What-is-Hinge
- [S9] Hinge on the App Store (India): https://apps.apple.com/in/app/hinge-dating-app-meet-date/id595287172
- [S10] Global Dating Insights, "India Becomes Hinge's Second-Largest Market": https://www.globaldatinginsights.com/from-the-web/hinge-india-second-largest-market/
- [S11] Hinge press, "Hidden Words": https://hinge.co/press/hidden-words (read for `replica/recon.md`, November 2026)
- [S12] Bumble Support, "Viewing who's liked you": https://support.bumble.com/hc/en-us/articles/28423161699485-Viewing-who-s-liked-you
- [S13] Bumble Help, "Is Bumble free to use?": https://bumble.com/en-us/help/do-i-have-to-pay-for-bumble-or-is-it-free-2
- [S14] Bumble Support, "Our safety features": https://support.bumble.com/hc/en-us/articles/28537051467293-Our-safety-features
- [S15] Bumble, "Bumble Premium and Premium+": https://bumble.com/en-us/the-buzz/bumble-premium
- [S16] Bumble Support, "An update on Bumble web": https://support.bumble.com/hc/en-us/articles/30996192802973-An-update-on-Bumble-web
- [S17] Bumble on the App Store (India): https://apps.apple.com/in/app/bumble-dating-app-meet-people/id930441707
- [S18] Bumble press release, "Bumble Gives Women More Choice to Make the First Move" (2024-04-30): https://www.businesswire.com/news/home/20240430323928/en/Bumble-Gives-Women-More-Choice-to-Make-the-First-Move
- [S19] Aisle on the App Store (India): https://apps.apple.com/in/app/aisle-indian-dating-app/id1001481078
- [S20] Aisle on Google Play: https://play.google.com/store/apps/details?id=com.aisle.app&hl=en_US
- [S21] DatingThings, "Aisle App Review" (a third-party review): https://datingthings.com/aisle-app-review/

---

## 4. The 60-second Instagram Reel script

About 135 words of voiceover, a calm pace. Every claim below is something the app really does today.

| # | Time | What to screen-record | On-screen text | Voiceover |
| --- | --- | --- | --- | --- |
| 1 | 0:00-0:03 | The welcome screen's route map: the two lines moving toward each other | **Tired of endless swiping?** | "Tired of swiping through endless profiles?" |
| 2 | 0:03-0:07 | The welcome screen: "Fewer, better introductions", then a tap on "Create an account" | **Kinaara: fewer, better introductions** | "This is Kinaara. Fewer people. The right people." |
| 3 | 0:07-0:15 | Edit profile: tap "Marriage" under what you want; then the Today tab, scrolling a demo card (name, age, intention, area, "5 to 15 km away") | **Say what you want. Meet people who want the same.** | "Choose what you want: marriage, or something long-term. Every day, you get a short list of people who want the same." |
| 4 | 0:15-0:23 | Open the card, type a note under "Add a note (optional)", tap Like ("Liked. 9 likes left today."); then, as the other person, the Likes tab with the like and its note | **10 likes a day. The same for everyone. See who liked you, free.** | "Everyone gets ten likes a day. Nobody can buy more. And you can see who liked you, for free." |
| 5 | 0:23-0:33 | Live in the web app: the rules card, I agree, Start, "Looking for someone…", the call with "Kabir's video is hidden" and the minute counting down, End, then "Like Kabir" (don't tap Show video: it would show the stand-in camera) | **Live: a short video call before you match** / **Their video stays hidden until you choose** | "Want to see them before you chat? Live puts you on a short video call with someone who fits. Their video stays hidden until you say so." |
| 6 | 0:33-0:40 | The card's "Photo verified"; then You, The blue tick: what it means, and "Get a gesture" (stop before the selfie) | **Blue tick = checked by a real person** | "A blue tick means our team checked their selfie against their photos." |
| 7 | 0:40-0:49 | As the other person: open the like, tap Like ("It's a match!"); in the chat type "you're stupid", tap Send, the "Send it anyway?" nudge appears, tap Edit message; then the card's distance band; then the chat's ⋮ menu with Block and Report (don't tap them) | **Kind chats** / **Your area, never your exact location** / **Block and report: always free** | "A hurtful message? Kinaara asks you to think again. Others see only your area, never your exact spot. Block and report are always free." |
| 8 | 0:49-0:54 | Privacy: switch on "Pause new introductions" | **Need a break? Pause any time.** | "Need a break? Pause, and come back when you're ready." |
| 9 | 0:54-1:00 | The end card: the Kinaara logo on graphite, kinaara.online | **Free to join · 18+ · kinaara.online** / **Works in any phone's browser · Android app** | "Free to join, for adults eighteen and over. Try Kinaara at kinaara dot online." |

**In every scene that shows a profile,** add a small caption: "Demo profiles". It's honest, and it tells viewers
these aren't real members.

**A Hinglish version** (the first Reel had one): hook "Swipe karte karte thak gaye?" and the line "Kam log. Sahi log."
in scenes 1-2; the rest can stay in simple English, or I can write it fully in Hinglish.

### Making it

- **Format:** 1080 x 1920, 30 fps, MP4. Record each scene a little longer than needed and trim.
- **Safe area:** keep on-screen text out of the top 250 px and the bottom 380 px (Instagram's buttons and caption)
  and away from the right edge.
- **Captions:** burn the voiceover in as subtitles too; many people watch muted.
- **Music:** pick it from Instagram's own library when posting (licensed for Reels).
- **Editing:** Instagram's own Reels editor or any free phone editor is enough.
- **Never in the video:** other apps' names; real members or their photos; numbers we don't have (members,
  matches, ratings, "trusted by"); stock photos of people or couples (their licences forbid dating ads, D099);
  countdowns or "hurry" offers.

---

## 5. Recording it: the private demo copy (ready 2026-12-10)

A private copy of the app runs on the laptop only while we record: its own database, the current
web app (named Kinaara, the live documents' version), and nothing shared with the live app or its
members. Two demo profiles made with your two friends' photos (they agreed), under made-up names:

- **Ananya, 25** (Saket, Delhi), looking for marriage; two prompts.
- **Kabir, 27** (Connaught Place, Delhi), looking for marriage; two prompts; the blue tick. His tick
  was set directly in the private copy (no selfie was checked): it shows what the tick looks like,
  and the "Demo profiles" caption covers it.

Each sees the other on Today ("5 to 15 km away"). Every scene was run once in a dry run (welcome,
Today, a like with a note, Likes, the match, the chat's nudge, the menu, pause, Live with the video
hidden), then everything was reset.

**To record:**

1. Tell me you're ready, so I can check the copy is still running.
2. Double-click `C:\Users\Asus\kinaara-demo-video\open-recording-windows.cmd`: three phone-shaped
   windows open, already signed in (left: signed out; middle: Ananya; right: Kabir).
3. Record one window at a time with the Snipping Tool's screen recording (Windows + Shift + R,
   drag around the window, sound off). Suggested order:
   - left: scenes 1-2;
   - middle (Ananya): Today's card (3), open it, note and Like (4), then You, Privacy, Pause and
     back off (8), then You, The blue tick, Get a gesture (6);
   - right (Kabir): Likes with her note (4), open it, Like, "It's a match!", then the chat: the
     nudge and the ⋮ menu (7);
   - middle and right together: Live (5): both I agree and Start; record the middle window.
4. A take went wrong? Tell me "reset the demo": the likes, the match, the chat and Live go back to
   the start (free calls and the Live rules included).

**What to know:**

- The windows are about 430 x 765 on this screen, so the clips are about half the Reel's
  1080 x 1920 and look a little soft when enlarged. For sharper clips, I can capture the scenes
  myself at 1080 x 1920 with the same steps (no pointer shows; you then edit them in Clipchamp,
  free in Windows 11, or on your phone).
- Live uses Chrome's stand-in camera, so nobody at the laptop appears and the two windows don't
  fight over the webcam; your own small preview stays black. Don't tap Show video.
- The nudge appears for words on the app's list, such as "stupid" or "bewakoof".
- When we're done, I stop the copy (it uses memory the live beta needs) and delete the demo
  profiles, their photos and the passwords if you want.

### The captured clips (2026-12-10)

Claude captured every scene on the private copy at the Reel's full size, 1080 x 1920, 30 fps, as WebM
files (VP9, no sound), in `Desktop\Kinaara Reel clips`. A soft circle marks each tap; typing appears
letter by letter. Edit them in Clipchamp (free in Windows 11: it opens WebM and exports the MP4
Instagram wants) or on your phone.

| clip | length | for scene | what's in it |
| --- | --- | --- | --- |
| 01-welcome | 9 s | 1-2 | the welcome with its video loop; "Create an account" tapped at about 6 s |
| 03a-what-you-want | 5 s | 3 | "A long-term relationship", then "Marriage" tapped in Edit profile |
| 03b-today | 4 s (still) | 3, 6, 7 | Today's card: Kabir, 27, Photo verified, Marriage, "5 to 15 km away" |
| 04a-like-with-a-note | 14 s | 4 | the card opened, his photos and prompts, a note typed, Like: "Liked. 9 likes left today." |
| 04b-likes | 4 s (still) | 4 | Kabir's Likes: Ananya, with her note |
| 05-live | 28 s | 5 | the rules and I agree (0-6 s), "Looking for someone…" (trim it), the call with "Kabir's video is hidden" and the minute counting (about 19-25 s), End, "Like Kabir" |
| 06a-blue-tick | 8 s | 6 | You, The blue tick: what it means, "Get a gesture" |
| 06b-verified | 4 s (still) | 6 | Kabir's blue tick page: "Your photos are verified" |
| 07-match-and-chat | 26 s | 7 | Ananya's profile, Like, "It's a match!", the chat: "you're stupid", the nudge, Edit message, a kind message, the ⋮ menu with Block and Report |
| 08-pause | 4 s | 8 | Privacy: "Pause new introductions" switched on |

Scene 9's end card isn't a capture: make it in the editor with the app's colours (graphite
#1c1b19 behind white text, marigold #f5b544 and teal #0e6670 as accents) and "Free to join · 18+ ·
kinaara.online". In 05-live the End tap's fading circle passes over "Like Kabir" for a moment: cut
just after the call ends if it reads as a tap.

### The finished Reel (2026-12-10)

`Desktop\Kinaara Reel clips\Kinaara-Reel-60s.mp4`: 60.00 s, 1080 x 1920, 30 fps, H.264, about 10 Mbps
(71.5 MB), no sound. Claude edited it from the captured frames with code, because Claude can't
operate Clipchamp's screen (no screen control, and it needs your Microsoft sign-in): section 4's nine
scenes at their timings, each scene's words at the top in the app's sign font, the app's screen
below in rounded corners, "Demo profiles" wherever a profile shows, 0.2 s crossfades, and the end
card (the two rings, KINAARA, "Fewer, better introductions", "Free to join · 18+", kinaara.online).
Windows' own media engine reads it as H.264 1080 x 1920, 30 fps, 60.00 s.

**To post:** add music from Instagram's library (licensed for Reels) when posting, or record the
script's voiceover lines in Instagram's editor; the words on screen already carry the message.
Upload from instagram.com on the laptop, or copy the file to the phone first (USB or Google Drive;
WhatsApp would shrink it).

### Version 2: voiceover, captions and zooms (2026-12-10)

`Desktop\Kinaara Reel clips\Kinaara-Reel-v2-voiceover.mp4`: 53.3 s, 1080 x 1920, 30 fps, H.264
(yuv420p, BT.709) with AAC stereo sound at -14 LUFS (true peak -1.5 dB), 8.8 MB. The owner asked for
Recordly, OpenCut, Kokoro, Remotion, HyperFrames and DaVinci Resolve, "the best ones for best results":

| tool | used? | why |
| --- | --- | --- |
| Kokoro-82M (hexgrad, Apache-2.0) | yes: the voice | its best-graded voice, af_heart (A); run through kokoro-onnx (MIT) with hexgrad's misaki G2P, so no GPU or PyTorch runtime is needed; "Kinaara" is spelled out as kinˈɑɹɑ (ki-NAA-raa) |
| Remotion 4.0.549 | yes: the edit and the render | React compositions rendered frame by frame in Chrome, with its own ffmpeg (H.264 and AAC); free for individuals and companies of up to 3 employees (a company licence beyond that) |
| HyperFrames (HeyGen, Apache-2.0) | no | also HTML to MP4, but it needs a system FFmpeg this laptop doesn't have; Remotion does the same job |
| Recordly (webadderallorg, AGPL-3.0) | its idea only | a desktop screen recorder with no way to apply effects to an existing video; its signature, zooming to the action, is rebuilt in Remotion |
| OpenCut, DaVinci Resolve | no | editors operated on screen, which Claude can't drive; Resolve is also a multi-GB install for a stronger PC |

Since Claude can't listen, whisper.cpp (base.en, MIT, through Remotion's installer) transcribed every
line: all nine came back as written, apart from the made-up name (heard as "Kinara" or "Kenara").
Its word timings drive the captions, which use the script's own words and light up as they are
spoken. Each feature gets a station sign (Today, Likes, Live, Blue tick, Safety, Privacy), shots
change on spoken words, and the end card's rings draw in and link. **Listen before posting**: the
pace, the voice and how "Kinaara" sounds are for your ear. Other voices or a different pace take
about 10 minutes to remake.

---

## 6. Posting the Reel, and YouTube (2026-12-11)

The owner: "now post this video on instagram and also make video of 7-10 mins for youtube by making
new channel with the attractive name for this app". Claude can't sign in to Instagram or Google (it
never types or keeps the owner's passwords), so **posting, creating the channel and uploading are the
owner's clicks**; everything to post is ready in `Desktop\Kinaara Reel clips`, with step-by-step
notes. Since D197 (web only), nothing points to the Android app any more: the Reel's end card now
says "Works in any phone's browser" without "Android app".

### Instagram (`Instagram post` folder)

`caption.txt` with an English caption (the voice is English), a Hinglish one, the comment to pin and
the profile's bio, with posting steps. **`Kinaara-Reel-v3.mp4`** is the Reel to post (rendered
2026-12-20: 53.3 s, -14.0 LUFS, its end card "Works in any phone's browser" without "Android app"),
with **`cover.jpg`** (1080 x 1920, the "This is Kinaara." frame; the words and the phone sit inside
the 3:4 crop the profile grid shows).
Music only from Instagram's library, low under the voice. No paid boost (Meta's permission for
dating ads first), and never another app's name.

### The YouTube channel (`YouTube` folder)

- **Name: Kinaara Dating**, handle **@kinaara.app** (no channel there on 2026-12-11; `@kinaara` is a
  music band's channel, so the bare name would be confused with it; `@kinaaradating` is the
  fallback). The app's name, plus what it is, so people searching for a dating app find it; the
  same handle is planned for Instagram (launch plan, section 4).
- `channel-description.txt` and `how-to-upload.txt` are ready; the picture (800 x 800, the rings) and
  the banner (2560 x 1440, everything inside the 1546 x 423 area all screens show) are rendered
  (`channel-picture.png`, `channel-banner.png`, from `Stills.tsx`); the rings fit the picture's
  round crop.

### The full tour: "Kinaara: the full app tour"

7:47, 1920 x 1080, 30 fps, with English subtitles (`YouTube\Kinaara-full-tour.srt`), YouTube
chapters, a thumbnail and the title, description and tags (`video-details.txt`).
**`YouTube\Kinaara-full-tour.mp4`, rendered 2026-12-20:** 7:47.6, 14,028 frames, H.264 High, 54 MB,
-14.1 LUFS, tagged BT.709, its index at the front. On 2026-12-11 Claude Code's memory guard stopped a
background render about 15% in (the laptop critically low on memory), so on the owner's go it ran in
the foreground in parts of under 10 minutes: one bundle, the sound alone, the picture in five parts,
joined without re-encoding, then the final pass (about 50 minutes in all). The frames either side of
each join match, and the subtitles and chapters are the ones built with this timeline.

| chapter | starts | what it shows |
| --- | --- | --- |
| Why Kinaara | 0:00 | the problem, who it's for, what "Kinaara" means (the shore) |
| Getting started | 0:37 | any phone's browser, sign-up (email, password, birth date, the code), home screen, the tour |
| Your profile | 1:06 | what you want (required), photos checked by our team, prompts, area and distance bands, LGBTQ+ labels, honest labels |
| Tips for your profile | 2:03 | clear recent photos, specific answers, a note about their profile |
| Today | 2:30 | preferences, up to 15 people a day matched both ways, nearer first, no endless feed |
| Likes | 2:56 | a note with a like, 10 a day for everyone, likes seen free, likes pause while 5 wait |
| Matches and chat | 3:23 | "Your turn", the hurtful-message nudge, the money tip, not end-to-end encrypted |
| Live video calls | 3:55 | matched both ways, video hidden until you choose, the controls, the relay, 5 free calls, the LGBTQ+ space, the nudity check (it won't catch everything) |
| The blue tick | 4:44 | a selfie with a gesture, compared by our team, deleted after |
| Safety | 5:00 | block, unmatch, private reports, photo holds, the guide and helplines |
| Before your first date | 5:38 | the safety guide's advice: take your time, somewhere busy, tell a friend, your own way home, never send money |
| Privacy and control | 6:16 | who can see me, pause, two-step sign-in, deletion (7 days to change your mind) |
| What it costs | 6:47 | free, and Plus at ₹299 for 30 days by UPI, which never renews itself or sells likes |
| Try Kinaara | 7:17 | kinaara.online, 18+, subscribe |

**How it was made:** 13 more scenes filmed on the private demo copy (D193) at 1080 x 1920 (sign-up
filled in but never sent, the tour, editing the profile, photos, preferences, a reply in the chat,
the report form never sent, the safety guide, privacy, two-step sign-in, deletion, Plus), with the
UPI pass switched on in the demo copy only and never filmed past "Pay"; 67 lines in the Reel's voice
(Kokoro af_heart), each checked by whisper; the phone on the right pushes in to what's being said,
and the chapter's points appear on the left as they're said, under a line of stops like the app's
own. Every claim was checked against section 1 and the screens, and the screens corrected one:
deletion keeps safety records, so the video says "your profile, photos and messages" are deleted,
not "everything". The reply cap of 5 is the beta's setting (the default; not overridden).

**Before uploading:** ask the two friends whether YouTube is fine too (they agreed to the Reel; this
video shows their demo profiles as well), and answer YouTube's AI question "Yes" (the voice is
synthetic). Not in it: music (YouTube Studio's Audio Library can add a free track) and Hindi.

---

## 7. The sales Reel and the 10-minute sales film, edited in DaVinci Resolve (2026-12-20)

The owner: "make video now using davinci one for reel and another for youtube video. reel of 1 minute
with voice and video of 10 minute with voice. the reel should be for marketing and video of marketing
plus features. So become a sales executive and best video editor to make attractive video so that
person can use and buy from this app". Both are in `Desktop\Kinaara Reel clips`, with posting notes:
`Instagram post\Sales Reel (DaVinci)` and `YouTube\Sales film (DaVinci)`; the Resolve project is
"Kinaara Marketing" (its backup and a README in `DaVinci project`).

| | the sales Reel | the sales film |
| --- | --- | --- |
| file | `Kinaara-Sales-Reel-60s.mp4` | `Kinaara-Sales-Film-10min.mp4` |
| length, size | 58.1 s, 1080 x 1920 | 9:59, 1920 x 1080, 20 chapters |
| voice | 10 lines (Kokoro af_heart, as before) | 92 lines |
| music | none in the file: Instagram's library when posting | original, generated here, ducked 10 dB under the voice |
| loudness | -14.0 LUFS | -14.1 LUFS |
| extras | `cover.jpg` ("Meet Kinaara."), caption, pinned comment | thumbnail ("Fewer swipes. Better dates." / "Is Plus worth it?"), title, description with chapters, tags, subtitles |

**The pitch, honestly.** A sales film that only says what the app does today (checked against the
beta's settings: up to 15 introductions a day, 10 likes, 5 free one-minute Live calls, Plus at ₹299
for 30 days with calls up to 10 minutes, no auto-renewal). It runs: the problem, three promises, how it
works, a day on Kinaara told as a story, how it differs from "many apps" (no app named), trust and
safety, privacy, a first-week plan, then Plus: what it adds, about ₹10 a day, and honest advice ("if you
mostly chat, the free version is all you need; if one minute always feels too short, Plus is made for
you"), how to buy it from the You tab (filmed on the demo copy with D199's row; never past "Pay"), quick
answers and the call to action. No invented offers, numbers of members or testimonials. Whisper heard
all 102 lines as written (the only differences were its spellings: "3,700", "LGBTQ+", "U-Tab").

**How it was made.** The motion graphics (phone push-ins, headlines, captions, chapter line) come from
the Remotion engines of the earlier Reel and tour, copied (`SalesReel.tsx`, `Film.tsx`) so those stay
unchanged, rendered without sound (the film in six parts of 3,000 frames, 6 minutes each). DaVinci
Resolve 20.0.1 (free), driven through its in-app bridge, is the editor: the project, the bins, both
timelines with the picture on V1, every voice line as its own clip at its exact frame on a mono track,
the music on its own track, and both renders (H.264, AAC 48 kHz; the film in 4 min 15 s). A last pass
set the loudness without touching Resolve's picture. Resolve 20.0's scripting has no transitions, fades
or speed changes (those need 21.1), so the motion stays in the graphics.

**Found on the way:** a mono voice clip on Resolve's default stereo track plays in the left ear only
(the first Reel render was silent on the right); the voices now sit on a mono track, measured equal
in both channels. The bridge has to be started from Resolve (Workspace > Scripts > resolve_bridge), and a
second start fails only because the first already holds its port.

**Before posting:** ask the two friends about YouTube (both videos show their demo profiles; they
agreed to Instagram); answer YouTube's AI question "Yes"; add Instagram's music to the Reel when
posting.

---

## 8. The channels' profiles, and posting both videos (2026-12-21)

The owner made Kinaara's Instagram account, its YouTube channel and an email for the app,
`kinaaraonline@gmail.com`, and asked: "guide me to instagram page settings like bio etc. what to fill
also for youtube ... also guide me for posting both video and reel on youtube and instagram". The
guide is `SETUP-AND-POSTING-GUIDE.txt`, beside the videos in `Downloads\Kinaara videos` (with the
channel picture and banner). The owner deleted `Desktop\Kinaara Reel clips` on 2026-12-21 (it's in
the Recycle Bin); the masters stay in `~\Movies\Kinaara` and `kinaara-reel-studio\out`. The owner does the clicks: Claude
can't sign in, and never types or keeps passwords.

- **The email:** `kinaaraonline@gmail.com` is the sign-in and the public contact of both accounts
  (2-Step Verification by app or passkey, backup codes on paper). Since 2026-12-21 (D203) it is also the
  beta's `CONTACT_EMAIL`: the website and its documents name it, and the alerts go to it; and (D204) the
  beta's emails, sign-up codes included, are sent from it.
- **Instagram:** a Business account, category "App page" (else "Internet company"); the username
  `kinaara.app`, as on YouTube; the name "Kinaara | Dating App India" (the name field is searched).
  Bio, 141 of 150 characters: "Dating that respects your time 🤍 / Up to 15 people a day, matched
  both ways / Equal likes · Free safety tools / 18+ · Free to join · India · Beta 👇" (and a
  Hinglish one). The link "Join free" goes to kinaara.online. The email is the contact; no phone
  (it would be public). Two-factor by app; Hidden Words on, with abuse and scam words in Hindi and
  English.
- **Music (D202):** a Business account gets only the music Instagram clears for business use, so the
  Reel's music comes from that list. Not a Creator account for film songs: the labels license those
  for personal use, and a brand's Reel using them can be muted. Both copies of the sales Reel's
  `caption.txt` now say so.
- **YouTube:** as planned in section 6 (Kinaara Dating, `@kinaara.app`, the rings and the banner).
  Plus: the contact email, country India, keywords, not made for kids, the phone check (custom
  thumbnails), comments held for review with stricter filtering, and People & Blogs and English as
  the upload defaults.
- **Posting order:**
  1. The Reel on Instagram first (the friends agreed to Instagram), 7-10 pm IST, shared to a Story
     with a link sticker.
  2. Only after both friends agree to YouTube: the film (its details file, AI "Yes", subtitles, end
     screen).
  3. The same Reel as a Short, with its own title and description (links in Shorts aren't
     tappable). The film becomes its related video once the channel has YouTube's advanced
     features.
  4. Each profile links to the other.

  The 10-minute film isn't for Instagram: it's 16:9, and Reels over 3 minutes aren't recommended
  to non-followers.

**Checked 2026-12-21** (third-party guides that cite Instagram's and YouTube's help pages, so these
are approximate; the apps have the final word):
- Instagram: bio 150 characters, name 30 (two changes in 14 days), up to 5 links.
- Reels over 3 minutes aren't recommended to non-followers.
- YouTube: a verified phone unlocks custom thumbnails; a Short's related-video link needs advanced
  features.
- Business accounts get only the business-cleared music.

Sources:
- https://www.outstand.so/blog/instagram-character-limits
- https://instapect.com/blog/instagram-reel-length
- https://www.trymaas.com/blog/instagram-business-account-trending-music-risks/
- https://outfeed.ai/blog/youtube-phone-verification/
- https://www.asendify.co/blog/how-to-add-a-related-video-link-to-youtube-shorts/ (citing YouTube
  Help 14075157)
