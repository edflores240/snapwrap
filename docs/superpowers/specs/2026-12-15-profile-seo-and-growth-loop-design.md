# Operator profile pages: search visibility and the guest growth loop

Status: draft for the owner's approval. Nothing is built.

## Where we already are (do not rebuild)

Already shipped, from the code and the 2026-12-13 directory spec:
- Public operator page `/u/[username]` with portfolio, services, testimonials, links and metadata.
- Booking flow `/u/[username]/book` and `/book/[token]`, and a review form `/u/[username]/review`.
- Opt-in directory: `profiles.directory_listed`, RPC `directory_search`, page `/explore?q=`, toggle in Settings.
- Guest pages show a plain-text "Powered by SnapWrap" (not a link, not tied to an operator).

So the marketplace is built as an MVP. What is missing is anything that makes people **find** it, plus the loop that feeds it.

## Intent

Make a client in the Philippines who searches "photobooth [city]" land on a SnapWrap operator, and make every guest at an operator's event a possible next client of that operator. Success: operator pages and city pages are indexed and show up for local searches, and booking requests arrive from guest pages.

## Goals
1. Search engines can discover and understand operator pages and the directory.
2. Guests at an event can reach the operator who ran it, in one tap.
3. City landing pages exist only where there are real operators.

## Non-goals and anti-goals
- No paid placement, no fake or seeded listings, no scraping.
- No empty city pages (thin pages hurt ranking).
- Do not take a fee on bookings yet. Without in-app payment we cannot see leakage, so it is not measurable.
- Do not touch the landing page rewrite (`app/page.tsx`, `app/layout.tsx`).

## Design

### 1. Crawlability (small, do first)
- `app/sitemap.ts`: lists `/`, `/explore`, every `/u/[username]` where `directory_listed` is true, and city pages from section 3. Reads through a new public RPC `directory_sitemap()` returning `username, updated_at` only for listed profiles (same pattern as `directory_search`, no table reads from the browser).
- `app/robots.ts`: allow public pages; disallow `/admin`, `/g/`, `/book/`, `/pair/`, `/booth`.
- `profiles` has no `updated_at` guarantee: **Call:** use `created_at` as the fallback `lastModified`.

### 2. Structured data and share previews
- `/u/[username]` adds JSON-LD `LocalBusiness` (name, description, `areaServed` from `location`, `url`, `image`, and `aggregateRating` only when the operator has at least 3 published ratings). Reviews are operator-curated today, so the markup must not claim more than that; verified reviews come later.
- Per-page `openGraph` image from the operator's logo or latest portfolio photo so shared links look good in Messenger and Facebook, where Philippine bookings mostly happen.
- `/explore` gets a canonical URL and keeps `?q=` pages `noindex` so search-result variants do not dilute rankings.

### 3. City pages `/explore/[city]`
- Source of truth: a normalized city taken from `profiles.location`. **Call:** start with a small hand-maintained list of Philippine cities and a match on that text, because free-text locations are inconsistent; a city page is generated only when at least **3** listed operators match, otherwise it 404s.
- Content: operators list (reuse the Explore card), a short intro, and a plain FAQ (typical rental range) that is written by us and not generated from operator data.
- Added to the sitemap only when it exists.

### 4. Guest-to-client loop (highest value)
- On `/g/[slug]`, the album page and the live slideshow QR screen, replace the plain "Powered by SnapWrap" with two links: "Photos by **[operator name]**" going to `/u/[username]`, and a smaller "Made with SnapWrap" going to the landing page. Operators can turn the first link off in Settings (**Call:** default on, because it is the main referral channel).
- `/u/[username]` reads an optional `?src=album|live|guest` and passes it through to booking requests as a `source` field so we can measure which placements produce bookings. Source is stored on the booking, not on any guest.

### 5. Later, not in this design
Verified reviews (token-based, from `/book/[token]`), embeddable booking widget, payments and fee, map and distance search.

## Approaches considered
- **A. Fix discovery on what exists (this doc).** Cheapest, builds on shipped code, measurable. Recommended.
- **B. Rebuild as a standalone marketplace site.** Duplicates existing pages and still has the chicken-and-egg problem. Rejected.
- **C. Paid placement or fees first.** Needs demand we do not have yet. Rejected for now.

## Constraints and risks
- Directory pages are server-rendered with the anon key and RPCs only; the new `directory_sitemap()` migration follows the same rule. **Migrations are written for the owner to apply, never run by us.**
- Search ranking takes weeks to months; the guest loop (section 4) pays back first.
- Operator-edited ratings in structured data can be judged misleading by search engines; hence the 3-rating minimum and the later verified-review step.

## Test plan (when built)
- Unit: sitemap includes only listed profiles; city page 404s under 3 operators; JSON-LD omits `aggregateRating` under 3 ratings.
- Browser: guest album shows the operator link when the toggle is on and hides it when off; `?src=` is stored on a test booking.
- Validate JSON-LD with a structured-data checker and check `robots.txt` / `sitemap.xml` output by hand.

## Left to the builder
Exact city list, intro copy and the Settings toggle label.
