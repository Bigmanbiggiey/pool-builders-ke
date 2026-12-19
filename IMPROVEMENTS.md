# SPBK: improvements and enhancements

_Written 2026-12-19. Based on the dev-toolkit (`Bigmanbiggiey/dev-toolkit`): its skills (SEO, accessibility, design, modern-web-guidance, engineering) and its `inspo/` recipe catalog. Checked against the running site at a 390 px phone width and against the code._

Rule that still applies: nothing here adds an invented price, number or claim. Wherever an idea needs a real fact, it says so and waits for SPBK.

**Status:** approved 2026-12-19. Build plan: [PLAN-IMPROVEMENTS.md](PLAN-IMPROVEMENTS.md). After reading the code: #24 dropped (clashes with the `BuildStages` island), #32 mostly exists already, #33 already exists (`studio/checklist.py`), #28 and #29 wait for SPBK content.

## What was checked

| Toolkit source | Applied to |
|---|---|
| `searchfit-seo` (technical SEO, schema) | `<head>`, JSON-LD, sitemap, robots |
| `design:accessibility-review` (WCAG 2.2 AA) | Tap targets, headings, focus, motion |
| `design:design-critique` + `inspo/` design rules | Phone layout of the home page (10,811 px tall at 390 px) |
| `modern-web-guidance` | `cross-document-transitions`, `visually-stable-font-fallbacks`, `defer-rendering-heavy-content`, `scrollytelling` |
| `engineering` / `security-review` | Lead API, throttling, headers, deploy |
| `inspo/recipes` | Effects that fit Direction E and work on mobile data |

What is already good: server-rendered HTML with islands, honeypot and throttle on `/api/leads/`, WebP with `srcset` from the Studio, `<details>` FAQ without JS, skip link, reduced-motion handling, empty fields hidden, 2FA and lockout on the Studio.

---

## P0: fix before launch (small, clear bugs)

| # | Issue | Evidence | Fix |
|---|---|---|---|
| 1 | **Section numbers skip "05"** when the trust block is hidden | Home eyebrows read 01, 02, 03, 04, **06**, 07 (trust is `05` and hidden until SPBK sends facts) | Drop the hard-coded numbers, or number them with a CSS counter on visible sections: `counter-increment` on `.eyebrow` |
| 2 | **No favicon** | `/favicon.ico` is a 404 on every page | Add `favicon.ico`, an SVG icon and `apple-touch-icon` (temporary wave mark now, the logo once SPBK sends the file) |
| 3 | **No share image** | No `og:image` or `twitter:card` on any page. Links shared on WhatsApp, TikTok and X (where all their traffic comes from) show no preview | Add a 1200×630 `og:image` (blueprint plan + tagline, no invented facts) plus `twitter:card=summary_large_image`. Project pages use their finished photo |
| 4 | **Lead throttle is per worker** | `CACHES` is `LocMemCache` and gunicorn runs `--workers 3`, so "20/hour" is really up to 60/hour per IP, and it resets on every deploy | Use a shared cache: Django's `DatabaseCache` (no new service) or Redis |
| 5 | **Footer links are too small to tap** | Footer phone, TikTok, X and Privacy links are 18 px tall. WCAG 2.2 (2.5.8) asks for 24 px | Add `py-1.5` (or `min-h-6 inline-flex items-center`) to footer links |
| 6 | **Designer dimension labels are tiny on phones** | The "8 m" / "4 m" labels on the plan render at about 8 px at 390 px wide. They are the signature of Direction E | Scale the SVG text by viewBox width, or render labels as HTML over the SVG, at 12 px or more |

## P1: performance (visitors are on phones and mobile data)

| # | Idea | Why | Source |
|---|---|---|---|
| 7 | **Self-host the three fonts** and preload the heading font | Google Fonts CSS blocks rendering, and the H1 (the likely LCP element) waits for it. It also sends every visitor's IP to Google, which the privacy page would have to mention | `modern-web-guidance: visually-stable-font-fallbacks` |
| 8 | **Add `font-size-adjust: from-font`** to body and headings | Bricolage and Inter swap in without the text jumping (CLS) | same guide ("Normalize the font size based on the primary font's x-height") |
| 9 | **Consider Preact (`preact/compat`) for the islands** | `react-dom/client` is 65 KB gzipped out of about 80 KB of JS in total. The islands are small and use only hooks. Preact would cut that to about 4 KB. Run the island tests first to confirm | Build output |
| 10 | **`content-visibility: auto`** on below-the-fold home sections (prices, projects, areas/FAQ, CTA) with `contain-intrinsic-size: auto 1200px` | The page is 10.8k px tall on phones; low-end Androids skip painting what isn't near the screen | `modern-web-guidance: defer-rendering-heavy-content` (never above the fold, and check keyboard order afterwards) |
| 11 | **Run Lighthouse in CI** (`@lhci/cli` on the built site, phone profile) | PLAN.md's "done means" has mobile ≥ 90 and JS ≤ 150 KB; make CI enforce both | `engineering:testing-strategy` |

## P1: SEO

| # | Idea | Note |
|---|---|---|
| 12 | Add `logo`, `image` and `priceRange` (only once real) to the `HomeAndConstructionBusiness` JSON-LD | Google's local business guidelines expect an image; use the logo once supplied |
| 13 | Add `lastmod` to the sitemaps (`updated_at` already exists on projects) | Helps new projects get crawled fast |
| 14 | Add `ItemList` JSON-LD on `/projects/` and `ImageObject` with captions on project pages | Their build photos are the strongest content |
| 15 | Pool-type pages: link to each other ("Other pools we build") and to the cost guide | Internal linking (`searchfit-seo:internal-linking`) |
| 16 | Make `/design/` the link in their TikTok and X bios, tagged with UTM (`?utm_source=tiktok&utm_medium=bio`) | The lead model already stores UTM, so the Studio shows which platform sends quotes |

## P2: lead flow and UX (more WhatsApp conversations)

| # | Idea | Why |
|---|---|---|
| 17 | **Shareable designs**: put the designer's choices in the URL (`/design/?shape=l&size=family&x=jacuzzi`) and add a "Share this design" button (Web Share API, then copy link) | Couples plan pools together; a shared link brings a second visitor back to the same plan |
| 18 | **Exact metres in the designer**: after picking a size, a − / + stepper per side (0.5 m steps), with the dimension lines updating live | "Draw your pool" with real metres is the promise of Direction E; presets alone are a picker, not drawing |
| 19 | **"Opening WhatsApp…" toast** after a WhatsApp click, with "Didn't open? Call 0714 855 296" | On desktop without WhatsApp nothing visible happens. Source: `inspo` recipe `toast` (Emil Kowalski), one toast, no stack |
| 20 | **Sticky header on phones, with the nav in a menu**: the current nav wraps to 2 rows and the header takes 170 px of the first screen | Moves the H1 and "Design your pool" up |
| 21 | **Price cards as a swipe row on phones** (scroll-snap, peek of the next card, "1 / 6" hint) | The six cards stack to roughly 1,600 px. Source: `inspo` recipe `hs` simplified to native scroll-snap; `modern-web-guidance: scrollability-affordance-hints` for edge fades |
| 22 | **Playful 404**: "This page has been drained." with a dry pool drawing and links to the designer and WhatsApp | `inspo` note: playful 404s get shared. Today the 404 is plain |

## P2: Direction E signature moments (from the `inspo/` catalog)

Picked for a blueprint-and-water look on cheap phones: CSS-first, reduced motion turns each one into a still image, no WebGL.

| # | Effect | Where | Recipe |
|---|---|---|---|
| 23 | **Pool fills as you scroll**: in "How we build", a water level rises in the plan as the visitor scrolls through the 8 stages (excavation, then blue water) | Home, stages section | `modern-web-guidance: scrollytelling` (`view-timeline`, `@supports ((animation-timeline: scroll()) and (animation-range: 0% 100%))`, no polyfill, decorative so no fallback) |
| 24 | **Sticky stacking stage cards** on phones: the 8 stages pile up instead of a long list | Home, stages on mobile | `inspo` `stack` (pure CSS) |
| 25 | **Page transitions**: project card to project detail morphs the photo (`view-transition-name` per project) | Projects list → detail | `modern-web-guidance: cross-document-transitions` (`@view-transition { navigation: auto }` inside `prefers-reduced-motion: no-preference`; Firefox just navigates) |
| 26 | **County marquee**: a slow band of all 47 county names under the hero ("Nairobi · Mombasa · Kisumu · …") | Home or areas | `inspo` `mq`; pauses on hover, stops with reduced motion. Coverage of all 47 counties is a confirmed fact |
| 27 | **Highlighter swipe** in coral behind "one conversation." when the hero loads | Home H1 | `inspo` `mark` |
| 28 | **Rolling counter** for the TikTok likes figure (already shown in the hero chip) | Hero chip | `inspo` `roll`. Only for real numbers: likes now, pools built and years once SPBK confirms them |
| 29 | **Play when in view**: project cards play a muted 3 to 5 s build clip when scrolled into view (on hover on desktop); never on data saver or low tier (`useDeviceTier` already exists) | Projects | `inspo` `play` adapted to tap/scroll ("hover → tap" rule) |
| 30 | **Splash ripple** on the main WhatsApp buttons when pressed | All coral CTAs | Design Spells "feedback and delight" idea; `transform` and `opacity` only |

Skipped on purpose: cursor effects (most visitors are on phones), preloaders (they slow the first screen), 3D and tilt heroes, ASCII and pixel looks (wrong brand).

## P3: Studio (owner side)

| # | Idea |
|---|---|
| 31 | Check photo uploads from the owner's phone: Studio accepts JPEG, PNG and WebP; iPhones shoot HEIC (Safari usually converts on upload, but test on a real iPhone) |
| 32 | Lead source chart on the Studio home (designer vs price row vs CTA, and TikTok vs X from UTM): one small bar chart (`dataviz` skill) |
| 33 | Content checklist for SPBK in the Studio (logo, prices, NCA number, first project): shows the owner what unlocks each hidden block. Studio already has `checklist.py`; link each item to the block it reveals |

## P3: security hardening

| # | Idea |
|---|---|
| 34 | Content-Security-Policy (start in report-only): `script-src 'self'` plus Plausible's host. The inline Plausible stub and JSON-LD need a nonce or a hash (JSON-LD is data and isn't blocked) |
| 35 | Set `X-Frame-Options`/`frame-ancestors 'none'` in Caddy too, not only Django, so `/media/` is covered |
| 36 | `SECURE_HSTS_SECONDS` defaults to 0 in Django while Caddy sends a year; pick one place (Caddy) and document it |

---

## Suggested order

1. **P0 items 1–6**: about half a day, all low-risk.
2. **Fonts and Preact (7–9)** and Lighthouse CI (11): the biggest speed win on mobile data.
3. **Shareable designs, the WhatsApp toast and the phone header (17, 19, 20)**: most likely to add leads.
4. **One signature moment**: the pool filling on scroll (23).
5. The rest once SPBK's content (logo, photos, prices) arrives.
