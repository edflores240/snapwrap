# Directory, marketing pages and phone-as-camera: design

Written for: the SnapWrap owner, who asked for ideas to be enriched. Decisions below are my calls (marked **Call**); the owner was away and asked me not to stop for questions.

## 1. Public directory ("Explore")

**Intent.** Event hosts search for a photo booth in their city, compare ratings, and request a date. Operators get free inbound leads, which is also the best reason for a new operator to sign up.

**Calls**
- **Opt-in listing**, off by default (`profiles.directory_listed`). Nobody is published without choosing to be. Toggle lives in Settings.
- **Search by text** (city, state, name, bio words) through one RPC, `directory_search`, which returns public fields only. No coordinates yet: a free-text location is what operators already type. *Phase 2:* a `lat/lng` from a city autocomplete plus a "within N km" filter and a map.
- **Ratings** come from the reviews the operator has approved on their profile (`testimonials[].rating`). Honest limit: operator-curated reviews are not independent. *Phase 2:* verified reviews, where only a client with a booking token (`/book/[token]`) can leave a rating, shown as "Verified client".
- **Ranking**: reviewed businesses first, by average then count; unreviewed ones after. No paid placement yet.
- Server-rendered `/explore?q=` so results are indexable. *Phase 2:* `/explore/[city]` landing pages for SEO ("photo booth rental in Austin").

**Anti-goals.** No scraping of private data (email, phone, booking settings never leave the RPC). No fake or seeded listings.

## 2. Other pages that help marketing and the business

Ranked by value for effort:
1. **City landing pages** `/explore/[city]`: generated from the directory, the main organic-search engine.
2. **Operator pricing/ROI calculator** on the landing page: "one 4-hour event pays for a year".
3. **Embeddable booking widget** and a **QR "Book us" poster** (print-ready PDF from the booking link): operators put them on their own sites and at events.
4. **Post-event share page** `/g/[slug]` already exists: add a "Book a booth like this" CTA and "Powered by SnapWrap" link. This is the viral loop: every guest sees it.
5. **Review request flow**: after an event is marked completed, one tap sends the client a link to rate (feeds verified reviews).
6. **Public gallery/portfolio embed** and a **blog/guide hub** (how to choose a photo booth, wedding checklist) for long-tail SEO.

## 3. Phone as the camera, with viewfinder

**Intent.** The operator walks around with a phone and shoots, while the booth screen shows the live view and receives the photos. Convenient for roaming photographers and for placing a better camera than the booth's webcam.

**Calls**
- **Pairing**: the booth shows a short code and QR (`/pair/<code>`). The phone scans it and starts sending video. Codes are random, single use and expire.
- **Transport**: WebRTC peer-to-peer video; signalling over Supabase Realtime broadcast channels (`pair-<code>`), so there is no new table and no server code. TURN is needed only on strict networks (add later).
- **Booth side**: the remote stream replaces the webcam as the existing `liveStream` source, so fisheye, filters, countdown and templates keep working unchanged.
- **Capture**: grab the frame from the remote video at stream resolution. *Phase 2:* ask the phone to take a full-resolution still and send it back over the data channel.
- **Roles**: (a) phone = camera, booth = screen/processor (this spec); (b) phone = remote shutter/viewfinder for the booth camera (cheap addition on the same channel).

**Risks.** iOS Safari requires HTTPS and a user gesture for the camera; Wi-Fi quality decides latency; keep the screen awake on the phone (Wake Lock API).

## Build order
1. Directory MVP (this commit): migration, `/explore`, settings toggle, landing link.
2. Phone pairing MVP: `/pair/[code]` sender, booth receiver, QR code.
3. City pages, verified reviews, embeddable widget.
