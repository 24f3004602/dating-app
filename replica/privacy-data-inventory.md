# Privacy data inventory

Date: 2026-11-05. Status: **implemented for the API** (stage 12a): every row
below is real, and the retention rules and account deletion run as jobs
(`app/modules/privacy/`, D083-D085). Nothing is collected from real people
yet (no deployment, no real mail provider). Regulatory frame: India's DPDP Act
and Rules; core obligations apply from 2027-05-13 [recon 22]. This is not legal
advice: periods marked **(R)** need a lawyer's confirmation before launch.

Principles:
- Collect the minimum.
- No precise location.
- No contact lists, ID documents or biometrics in the MVP.
- Consent is recorded with versions.
- Deletion is real, and every exception is listed below.

The periods live in one file, `app/modules/privacy/retention.py`; change it and
this table together.

| data | purpose | source | stored in | who can see it | retention | when the account is deleted |
| --- | --- | --- | --- | --- | --- | --- |
| email | login, codes, service notices | member | `users` | the member; staff when handling a case (not shown in the moderation views so far) | while the account exists; an unverified sign-up is deleted after 7 days | deleted. For a **banned** account only, a keyed hash (HMAC-SHA256) is kept 1 year **(R)** so the address can't sign up again at once (`deleted_accounts.email_digest`) |
| Google sign-in link (D134): Google's account ID (`sub`) for the provider `google`, when it was linked and last used | signing in with Google; confirming a deletion | Google, when the member chooses to sign in with it | `user_identities`. Not kept: Google's tokens, the name (shown nowhere; it rides only in the signed 15-minute ticket while a sign-up is finished), the photo, anything else from Google | the member's own sign-ins; not shown to staff | while the account exists | deleted with the account (cascade at the purge) |
| password | authentication | member | `users`, as an Argon2id hash only | nobody | while the account exists | deleted |
| birthdate | age gate (18+); show age | member | `users` | others see age in years only; staff see age | while the account exists | deleted. Under-18 attempts are never stored |
| display name, gender, interested in, intent, bio, prompt answers | matching and display | member | `profiles`, `profile_prompts` | eligible members (daily set, matches, people who liked them); staff for reports | while the account exists | deleted |
| LGBTQ+ labels (D160): up to three from a fixed list (trans, gay, lesbian, bisexual, queer, pansexual, asexual, intersex, questioning). **Sensitive:** sexual orientation and gender identity | shown on the profile, as the member chose; the key to Live's LGBTQ+ space, which only the member's own choice puts them in (D161); otherwise not used for matching (gender and interested in decide) | member, by choice only: none by default, never asked for or guessed | `profiles.identities` | whoever can see the profile (the form says so); not shown in the staff console | until the member removes them, or while the account exists | deleted |
| a selfie for the blue tick (D164): the photo, re-encoded without metadata, and the gesture asked for | to compare with the member's own photos, by a person (no face recognition) | member, with the camera, only if they ask for the tick | private object storage, keyed from `photo_checks.storage_key` | our staff reviewing it (a moderator or an admin, never their own); never other members | until the decision, deleted then; at most 14 days if nobody decides; with the account | deleted |
| the blue tick and its record (D164): `profiles.photo_verified_at`; each check's gesture, state, times, reason and who decided | show that the person in the photos uses the account; explain a refusal | system, our staff | `profiles`, `photo_checks` | the tick as a yes or no to whoever can see the profile; the rest the member and staff | the tick until a new photo or the account goes; the records while the account exists | deleted |
| area (coarse; one change per 24 h): one of Delhi NCR's areas or a town across India of more than 15,000 people (D162) | distance buckets, discovery, and Live within both members' distance (D162) | member choice from a list (searched by name) | `profiles.area_id` | others see the area or town name and a distance bucket, never coordinates | while the account exists | deleted |
| photos and derived sizes, plus an image hash (only two re-encoded JPEGs with no metadata are kept; the upload is discarded) | display; abuse signal (planned) | member | private object storage (development: local disk under `var/media`); `photos` | eligible members via signed URLs; staff | until the member deletes the photo; a photo a moderator rejected stays visible only to its owner until they delete it; a photo held after a report (D157) is visible only to its owner until staff decide, with the time it was held (`held_at`), cleared by the decision | rows deleted in the purge transaction; the files by a queued job in the same transaction, retried 8 times. No photo hash is kept (the duplicate-photo signal isn't built) |
| likes, passes, like comments and what a like was about | matching | member actions | `interactions` | the target sees likes and comments; passes are private | while both accounts exist | deleted, both directions |
| matches | chat access | system | `matches` | both participants | open: while both accounts exist; **ended (unmatch, block, ban, deletion): 30 days, then deleted with the conversation** | deleted |
| messages | communication | members | `messages`, as plain text in PostgreSQL (no end-to-end encryption, and the app says so); a `flag` from the nudge lists. Never in logs, never in Redis (hints carry IDs only). The app holds them in memory only, cleared on sign-out | the two participants; staff only for reported messages, as the copy in the report | hidden at once when a match ends; **deleted 30 days after it ends** | deleted with the match (the other person's messages too: the conversation is gone). A report keeps its own copy of the reported message |
| read pointers | unread counts | system | `match_reads`, and `last_message_*` on matches | the member only (no read receipts, D072) | the life of the match | deleted |
| realtime tickets and connection slots | live updates | system | Redis: ticket digests (SHA-256) with the user and session ID; connection IDs per user ID | nobody | 30 s (tickets, single use); 75 s after the last heartbeat (slots) | expire; the deletion request closes every connection at once |
| blocks | safety | member | `blocks` | the blocker only | while both accounts exist | deleted, both directions |
| reports (reason, details, the reported item and a copy of a reported message) | safety | member | `reports` | the reporter (status only, never the action); staff (the reporter only as an ID) | **the reporter's ID is removed 90 days after resolution, and the report deleted 2 years after resolution (R)**; open reports stay until resolved | kept under the safety exception, without the link to the deleted person (SET NULL). An open report about an account delays its purge, at most 30 days |
| moderation actions, audit log (actor and target IDs, action, request ID; details hold codes and counts only: a member lookup (D158) records how staff searched and how many they found, never the address or name searched for) | accountability | staff, system | `moderation_actions`, `audit_log` | admins | 3 years **(R)**, removed by `app_purge_expired_records()`: the app can't delete anything younger | kept under the exception (IDs only) |
| consent records (kind, document version, time) | proof of notice and consent (DPDP) | member | `consents` | the member; admins | the life of the account, then 1 year **(R)** | copied into `deleted_accounts.consents` (with the user ID and dates), kept 1 year, then deleted |
| deleted-account record (user ID, request and deletion times, banned or not, consents, banned email hash) | proof of consent; stopping banned re-registration | system | `deleted_accounts` | admins | 1 year **(R)** | this row *is* what remains |
| session token on the device | staying signed in | system | native keystore; on the web an HttpOnly, Secure, SameSite=Strict cookie that only the API's host receives and no script can read (D152) | the member's device | until sign-out or expiry (30 days); on the web with "Keep me signed in" off, until the browser closes | cleared at sign-out; the server revokes every session at the deletion request and clears the web cookie |
| app tour on the device (D136): that the offer was answered ("yes"), and the reading-aloud choice ("on" or "off") | not offering the tour twice; keeping the member's voice choice | the member's device | expo-secure-store on phones; the browser's localStorage on the web (neither is secret; nothing names the account) | the device only | until the app's data is cleared | not affected (nothing on the server); kept at sign-out |
| full-screen ads shown (D137): the times, in the last 24 hours | keeping the daily cap across restarts | the app | expo-secure-store on the phone (only builds with ads) | the device only | 24 hours (older times are dropped) | not affected; nothing on the server |
| sessions (SHA-256 of the token, client type, timestamps, the first user-agent product token only) | authentication | system | `sessions` | the member (device list, later) | 30 days after expiry or revocation | revoked at the request, deleted in the purge |
| staff second factor (stage 14): the TOTP secret, encrypted with AES-256-GCM; the last time step used; recovery codes as HMACs; enrolment tokens as SHA-256 | staff sign-in (D090) | system | `staff_mfa`, `staff_recovery_codes`, `staff_enrollments` | nobody (the staff member sees the secret and recovery codes once) | while the staff account exists; enrolment tokens 30 days after use or expiry | deleted with the account |
| subscriptions (stage 16b, sandbox) | the plan: who has it and until when | the payment provider's webhooks | `subscriptions` (provider subscription ID, status, paid until); `payment_events` (event IDs, 90 days). No amounts, cards, UPI IDs or invoices | the member (status); admins | while the account exists; event IDs 90 days | deleted; a live subscription is cancelled at the provider at the deletion request |
| Plus pass payments (stage 23c, D127): an 8-character code, amount, days, status, the 12-digit UPI reference (UTR) the member sends, sent and decided times, the deciding admin, a reject reason, the pass's start and end | selling the pass; proving a payment once (replay); accounting | the member (the reference); system; an admin's decision | `plus_payments`. The payer's UPI ID, name and bank details are never asked for or stored; the server reads no SMS, inbox or bank statement | the member (their own); admins (codes, amounts, references and dates, never who), audited | unpaid attempts 30 days; every other record 8 years **(R)** (accounting) | kept, with `user_id` cleared at the purge (accounting records); unpaid attempts deleted with the rest |
| push tokens and platform (stage 16) | sending discreet pushes to the member's phone | the member's phone, when they turn notifications on | `push_devices`, one per session | nobody (Expo, Apple and Google see the token to deliver) | while the session lives; removed at sign-out or when Expo reports the token dead | deleted with the session and the account |
| notification preferences (stage 16) | which kinds to push | member | `notification_prefs` | the member | while the account exists | deleted |
| notices from the team (stage 16; D159) | telling a member about a warning, a new version of the documents, and the rules every 90 days (IT Rules 3(1)(c)) | staff action; the daily notices job | `member_notices` (kind, time, read; for new documents, the version) | the member | while the account exists | deleted |
| push tickets (stage 16) | checking delivery and dropping dead tokens | system | `push_tickets` (receipt ID, token) | nobody | until checked, at most 24 hours | expire |
| staff console cookies (stage 14b) | keeping a staff member signed in to the console | system | the staff member's browser: `__Host-staff` (the session token) and `__Host-staff-step` (the sign-in challenge), HttpOnly, Secure, SameSite=Strict | nobody else; page scripts can't read them | until the session ends (12 hours at most) or sign-out; the challenge 5 minutes | cleared at sign-out; the API revokes the session |
| staff sign-in challenges | the step between password and code | system | Redis: SHA-256 of the challenge, the user ID, the attempt count, a pending secret (encrypted) | nobody | 5 minutes, or until used | expire |
| beta invite list (stage 18, D096; not required since D133, 2026-11-19: sign-up is open) | invite-only sign-up, when a server turns it on | the owner, from the testers' addresses | `signup_invites`: an HMAC-SHA256 of the normalised email and its expiry, never the address | nobody (it can be checked, not read) | until the email is verified, or 30 days | already gone once the email is verified |
| waitlist entry (stage 20c, D101) | one confirmation email, then one email when the app opens; nothing else | the visitor, on the website's form | `waitlist_entries`: the normalised email (needed to write to it), joined and confirmed times, the privacy notice version shown; the confirmation token only as SHA-256; the 18+ answer is checked, not stored | the operator through the CLI's counts only (no command prints addresses); Gmail when it sends | unconfirmed: until the link expires (7 days); confirmed: 30 days after the opening email, at most a year; the leave link in every email deletes it at once | not linked to accounts |
| one-time codes | verification | system | `one_time_codes` (HMAC only, plus attempts); the plaintext exists only in worker memory and the email | nobody | 1 day after expiry | deleted |
| daily picks (candidate, rank, distance bucket) | discovery | system | `daily_picks` | the viewer | 7 days | the account leaves everyone's sets at the request; deleted |
| discovery preferences (age range, distance bucket) | discovery | member | `preferences` | the member | while the account exists | deleted |
| rate-limit counters | abuse prevention | system | Redis, keyed by an HMAC of the email, IP or user ID (no plain values) | nobody | 1 minute to 24 hours (TTL) | expire |
| job queue rows | sending codes and notices; deleting files; the privacy jobs | system | `procrastinate_jobs` and `procrastinate_events` (user ID or object keys, purpose or notice kind; never an email or a code) | engineers | succeeded jobs deleted at once; failed, cancelled or aborted jobs 30 days after they end (`privacy:remove_old_jobs`) | a failed job naming the user ID lasts at most 30 days |
| security logs (truncated IP, route template, method, status, duration, request ID, user ID) | security, breach detection | system | log store (stdout in development; to choose at deployment) | restricted engineers | 1 year (DPDP minimum for such logs), then deleted by the log store's retention setting (deployment, stage 17) | kept under the exception, then deleted |
| backups | disaster recovery | system | beta (D096): `backup.sh`, daily, the database and photos on the server's own disk, 7 days, and an encrypted copy of each in the owner's Google Drive, 7 days, then up to 30 days in Drive's trash (D149; the key only in the owner's password manager); launch: provider backups | restricted engineers | 30-day rolling **(R)** | deleted data disappears when the backups age out; members are told so |

## Account deletion (D083)

1. **Request** (`POST /v1/me/deletion`, with the password; 5 tries an hour):
   the account is hidden everywhere at once, every session is revoked, its
   realtime connections close (4401), open matches end and the other person's
   chat closes live, and it leaves everyone's daily set.
2. **Grace period, 7 days.** Signing in shows the date and offers to keep the
   account (`POST /v1/auth/restore`); a password reset still works. Ended
   matches stay ended. While the account is the subject of an open report the
   purge waits, at most 30 more days, so deleting can't erase evidence before
   moderators look.
3. **Purge** (hourly, one transaction per account): the record in
   `deleted_accounts` is written, the photo files are queued for deletion,
   and the user row is deleted; the database cascades to everything else.
   Banned accounts are purged the same way 90 days after the ban **(R)**,
   unless reinstated.

What deletion does **not** reach, and the app and privacy notice must say so:
- **Backups:** deleted data stays in backups until they age out: 7 days on the beta, on the computer and in the encrypted copies in Google Drive, whose trash keeps a deleted copy up to 30 more days, unreadable without the owner's key (D149); launch: 30 days.
- **Emails already delivered** sit in the member's mailbox. The email provider's own logs follow its retention, which we can't erase (provider not chosen).
- **Security logs** keep the user ID for up to 1 year.
- **Kept on purpose:** reports, moderation actions and the audit trail, under the exceptions above.
- **Other people's devices:** a match's app may still show a conversation already on screen until it refreshes. The chat closes live, but we can't wipe another phone.

Members who can't sign in (suspended, banned, or without a working password
or Google account) ask by email from the account's address. The operator
checks the request came from that address, then runs `datingapp-api
delete-account` (D150), which does what the member's own request does; a
suspended or banned account keeps its status, so it can't sign in to "keep"
the account, and a sign-up that never confirmed its email is left to the
sweep. The website's `/delete-account` page (Google Play's rule) gives every
way, what is deleted, and what is kept and for how long.

## Store review (stage 12, 2026-11-05)

| store | what's there | how it's cleaned | verified by |
| --- | --- | --- | --- |
| PostgreSQL, app tables | every row above | cascades on user deletion; the hourly sweep | PRIV-* tests: each table checked empty for the purged account; each sweep rule at its boundary |
| PostgreSQL, job tables | IDs, object keys, kinds | succeeded jobs deleted at once; the rest after 30 days | the real worker runs all three privacy jobs; the old-jobs task calls procrastinate's own clean-up |
| object storage | two JPEGs per photo, under random keys | deleted by `media:delete_objects` after the row is gone (photo delete or purge) | PRIV-P1 (memory storage), PRIV-W1 (the real worker) |
| Redis | rate-limit counters (HMAC'd keys), realtime tickets and slots, pub/sub hints (IDs only) | TTLs; nothing personal to delete | by design; RT-* tests |
| logs | request lines with the user ID; no bodies, emails, tokens, codes or message text | the log store's retention (to set at deployment) | FND-L1, SEC-1, MSG-L1, RT-9 |
| email provider | messages sent (codes, notices) | the provider's retention; can't be recalled | not connected yet |
| devices | session token; data in memory; the app tour's two flags (D136) | cleared at sign-out and after a deletion request (the query cache too); the app signs out when the server ends its session; the tour's flags stay (nothing personal) until the app's data is cleared | MOB-11 (keystore cleared), E2E-5, TOUR-APP-1, E2E-19 |

Residual gaps:
- A photo file whose deletion job fails 8 times is left in storage with no row pointing to it. Its job stays visible for 30 days. A reconciliation sweep that lists the bucket comes with the bucket adapter (owner setup).
- The duplicate-photo signal isn't built, so no photo hash outlives its photo.
| Live call records (stage 23, D123) | pairing, the free-call count, safety reviews | system | `calls`: the two member IDs, their device IDs (random per screen visit), when it was paired, connected and ended, how it ended, the call's limit, whether each side was on a free call; the two session descriptions only while the call is open (relay addresses only on servers) | the two members (their own call); staff only through a report naming the call (when and how long) | 90 days **(R)**; longer only while an open report names the call | deleted with the account (cascade) |
| Live state (stage 23) | the Live rules accepted, free calls used, the LGBTQ+ space chosen (D161) | member, system | `call_members` (rules version and time, free calls used, `lgbtq_only`) | the member; the space's choice decides who they're paired with (with a label only), but nobody is told it | while the account exists (the free count must outlive the call records) | deleted |
| The other person's video, looked at by Live's nudity check (D168, D171) | spot nudity in calls with strangers | the call's video, on the viewer's own device (the web app, and the Android app from version 0.1.20) | nowhere: a look a second is scored on the device and dropped; only a firing sends up to 3 stills, and the server keeps them only for a hold (the row below). On Android a firing's stills wait as JPEGs in the app's own cache, deleted after two minutes, at the call's end or the next start | nobody (the app's cache is private to it) | two minutes on Android; none in the browser | none |
| Live's nudity check: its firings (D167) | warn first, hold after a warning; the hold's context for staff | system, from the viewer's device | `live_check_flags`: the call, whose video, whose device, warning or hold, the check's score, the report a hold made | the member whose video it was is told of a warning (when, not by whom); staff see a member's firings on any report about them | with the call record: 90 days **(R)**; only warnings from the last 90 days count | deleted (cascade) |
| Live's nudity check: still frames of a call (D167). **Sensitive:** they may show someone undressed | the evidence an admin looks at before deciding a hold | the viewer's device, when the check fires again after a warning (a warning's frames are dropped unread) | private object storage, re-encoded without metadata, keyed from `report_frames.storage_key`; `reports.source` `live_check` | admins only (each view audited), never moderators or members | 30 days after the decision, 90 days after they were taken at the latest | kept with the report until then: evidence about the person shown (the report loses its links to deleted accounts) |
| Live queue (stage 23) | waiting to be paired | member | `call_queue` (member, device ID, joined, last heartbeat) | nobody | until paired or left; swept an hour after the last heartbeat | deleted |
| audio and video in Live calls | the call itself | member's device | **nowhere on our side**: media goes between the two devices through the relay; nothing is recorded | the other person (who could record their own screen, as the Live rules say) | not kept | n/a |

## External processors (none connected yet)

| processor type | data shared | status |
| --- | --- | --- |
| email delivery | email address, code or notice text | **beta: Gmail over SMTP** (a dedicated account, owner's choice, D096); the adapter works with any SMTP provider. Gmail keeps a copy in the account's Sent folder: delete it with the beta data. Launch: a provider with our own domain; check its log retention, which we cannot erase, and list it in the privacy notice |
| sign in with Google (D134) | at sign-in only, by the member's choice: Google learns the person signed in to the app; the app sends Google nothing else (the web app's code exchange sends only the code, our client ID and secret) | **on in the web app** (D134, D135; Android waits for the owner's Android OAuth client); named in the privacy notice (Google's own terms and privacy policy) |
| speech for the app tour (D136) | only the tour's own fixed words, never anything about the member, while reading aloud is on: the phone's text-to-speech engine (usually Google's, on the phone); in the web app, the browser's voice, which some browsers (Chrome's "Google" voices) make on their maker's servers | **in use with the tour**; it prefers a voice on the device |
| ads in the Android app: Google AdMob (D137) | for members without Plus whose app shows ads: the phone's advertising ID, IP address, device and app information and ad events (shown, tapped), to show, cap, measure and protect ads; non-personalised requests; nothing from the account (no name, profile, preferences, matches, messages or calls) | **built, off** (no published build shows ads; the code never starts while ads are off); the privacy notice `beta-2026-11-25` says so and promises an update before ads go on; Google keeps it under its own policies |
| cloud host, database, object storage | everything above | **beta, first: the owner's own computer** (D097), with the data on its disk (device encryption advised); **then a Lightsail server in Mumbai** (D096). Photos on that disk; everything deleted when the test ends. Launch: to choose, India region. Backups: 30-day rolling |
| backup storage: Google Drive (home beta, D149) | the daily backup (the database and the photos), encrypted on the computer before it leaves, to a key only the owner holds: Google stores the encrypted files, their names, sizes and dates, and can't read them | **active since 2026-11-24**; 7 days, then up to 30 in Drive's trash; named on the website's deletion page (D150) and in the privacy notice since `beta-2026-11-25` |
| network: Cloudflare (home mode only, D097) | all traffic passes through it, encrypted between the phone and Cloudflare, then through the tunnel | **planned for the home beta**. API and photo responses are `no-store` or `private`, so they aren't cached; the app's own code files are. Named in the tester notice. Check Cloudflare's privacy terms and log retention before going live |
| push delivery: Expo push service, then Apple (APNs) and Google (FCM) | the push token and the discreet text ("You have a new message."), never names, message text or IDs | **not connected** (needs the owner's EAS project and credentials); the adapter is built and tested against a fake server; the privacy notice `beta-2026-11-25` says push is switched off and promises an update first. Expo's own retention of tickets is a day; check its privacy terms before connecting |
| app download: GitHub Releases (D154) | nothing from us: whoever downloads the APK from the website's link fetches it from GitHub, which sees their IP address and browser details under its own privacy statement, and learns nothing about any account | **in use since 2026-11-24**; named in the privacy notice `beta-2026-11-25` |
| payments: Razorpay (website) | nothing from us about the member: they enter their payment details in Razorpay's own checkout; we keep only the subscription ID | **not connected** (needs the owner's account and KYC). Razorpay holds payment data under its own terms and RBI rules; check them, and invoicing and GST, before going live (D094) |
| TURN relay for Live calls: Cloudflare Realtime (D123) | the devices' IP addresses and the media packets it relays, for the call's duration; a short-lived credential per call; no names or IDs from us | **named in the tester notice `beta-2026-11-19` (D128)**; connected once the owner's Cloudflare TURN key is in (`CALLS_ICE=cloudflare`); until then Live is unavailable on servers |
| payments: the member's bank, UPI app and NPCI (D127) | nothing from us: the member pays from their own UPI app to the owner's UPI ID; we see only the reference they send us, and the owner's bank shows the payment | **in use with `PAYMENTS_BACKEND=upi`**; not a processor of ours (the payment runs under the member's and the owner's own bank terms). Invoicing and GST stay the owner's (D094) |
| later: SMS, verification vendor, error tracking | only what each needs | each requires a review and an inventory row before use |

## Member rights flows

| right | how | status |
| --- | --- | --- |
| access | a copy of my data, or a summary of what is held and why | **planned** (D086): this inventory is the summary; requests go to the grievance contact until an export exists, before launch |
| correction | edit profile; email change later | profile: done; email change: planned |
| erasure | account deletion from the profile screen (any state) or Privacy, in the app or the web app; sessions revoked at once; keep the account by signing in within 7 days; members who can't sign in ask by email and the operator runs the same request (D150); the website's `/delete-account` page explains it all without the app | **done**: API (12a, 27c) and app (12b), web e2e; the website's page (27c; E2E-21 runs in CI); native device pass pending |
| grievance | in-app reports, and the grievance officer by email | **live since 2026-11-25** (D155): `kinaara.online/complaints` names the grievance officer and the contact, with the IT Rules' limits (24 hours to acknowledge, 7 days to resolve, 2 hours for intimate or impersonating images); requests about personal data within the DPDP limit of 90 days |
| consent withdrawal | deleting the account withdraws consent to the terms and privacy notice; nothing else is consent-based yet | done through deletion (D086) |
