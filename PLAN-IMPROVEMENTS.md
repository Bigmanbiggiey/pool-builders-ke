# SPBK: improvement build plan

_Approved 2026-12-19. Source list: [IMPROVEMENTS.md](IMPROVEMENTS.md) (item numbers below refer to it)._

Same rules as the main build: nothing invented reaches the site (no prices, counts or claims that SPBK hasn't confirmed), every effect has a still version for reduced motion, low-tier phones and data saver, and every phase ends with `pytest`, `npm run lint && npm run typecheck && npm test && npm run build` green.

**Changes to the list after reading the code**
- #24 (sticky stacking stage cards) is **dropped**: the stages are already a click-through island (`BuildStages`), and a second stage pattern would compete with it.
- #32 is **mostly done**: the Studio home already charts leads by source for the week. Only the TikTok/X/other breakdown (from `utm_source`) is new.
- #33 is **done**: `studio/checklist.py` ("Hidden on your site") already links each missing fact to where it's added.
- #28 (rolling counter) and #29 (play in view) **wait for content**: real counts and short clips from SPBK.

## Phases

| Phase | Items | Effort | Branch |
|---|---|---|---|
| A. Launch fixes | 1–6 | ½–1 day | `improve/a-launch-fixes` |
| B. Speed | 7–11 | 1½–2 days | `improve/b-speed` |
| C. SEO | 12–16 | ½ day | `improve/c-seo` |
| D. Lead flow | 17–22 | 2–3 days | `improve/d-leads` |
| E. Signature moments | 23, 25–27, 30 | 1½ days | `improve/e-moments` |
| F. Studio and security | 31, 32, 34–36 | 1 day | `improve/f-hardening` |

About **7–9 working days** in all. A and B first (launch blockers and speed), then D (leads), and C, E, F in any order. Each phase is one branch and one PR.

---

## A. Launch fixes

| # | Change | Files | Test |
|---|---|---|---|
| 1 | Number home sections with a CSS counter instead of hard-coded "01 —". `counter-reset: section` on `main`, and `.eyebrow[data-n]::before { counter-increment: section; content: counter(section, decimal-leading-zero) " — " }`. A hidden section never renders, so the numbering stays 01–06 or 01–07 | `site.css`, `home.html`, `partials/{designer,stages,trust}.html`, cost guide if it numbers | pytest: home HTML has no literal `05 —`; Playwright check at the end of the phase reads the visible numbers in order |
| 2 | Favicon set: `favicon.ico` (32 px), `icon.svg` (the wave mark already in `nav.html`), `apple-touch-icon.png` (180 px, navy background). Serve `/favicon.ico` through a `RedirectView` to the static file | `backend/static/icons/`, `base.html`, `core/urls.py` | pytest: `/favicon.ico` → 301 → 200 |
| 3 | Share image: `og:image` 1200×630 + `twitter:card summary_large_image` + `og:image:alt`. A static default image built from Direction E (navy grid, pool plan with metre lines, "Your dream pool starts with one conversation.", phone number) with no invented facts. Project pages override with their finished photo's largest variant; pool-type pages use the default | `backend/static/og/default.png`, `base.html` (`{% block og_image %}`), `portfolio/detail.html` | pytest: every page in the `test_pages_render_without_placeholders` list has an absolute `og:image` URL |
| 4 | Shared cache for the lead throttle: `DatabaseCache` (no new service). Add `createcachetable` to the container start command before gunicorn | `settings.py`, `Dockerfile`, `deploy/README.md` | pytest: throttle test runs against the DB cache (override in `conftest.py` is removed) |
| 5 | Footer links get a 24 px+ tap area: `inline-flex min-h-6 items-center py-1` | `partials/footer.html` | Playwright: no visible link or button under 24×24 px at 390 px |
| 6 | Designer labels readable on phones: render the "8 m"/"4 m" labels and the header line as HTML positioned over the SVG (percentages from the plan box) at 12–13 px, and shorten the header to `PLAN · NOT TO SCALE` so it stops wrapping. The SVG keeps its `aria-label` | `PoolDesigner.tsx`, `lib/designer.ts` (label positions as %) | Vitest: labels show the picked size; Playwright screenshot at 390 px |

**Status 2026-12-19: built** on `improve/a-launch-fixes`. Changes from the plan: #2 serves `/favicon.ico` straight from `backend/public/` (WhiteNoise root files) instead of a redirect; #4 creates the cache table in core migration `0003` instead of a separate `createcachetable` step. The shared cache also fixes a second bug: Site settings were cached per worker, so after a Studio edit other workers served the old values for up to 5 minutes. Brand-asset sources and how to regenerate them: `tools/brand-assets/`. Still to do on staging: check the share preview with a link-preview debugger.

**Done when** the home page at 390 px shows sections numbered in order, a favicon, a share preview (checked with a link-preview debugger on staging), and no tap target under 24 px.

## B. Speed

| # | Change | Detail |
|---|---|---|
| 7 | Self-host fonts | Install `@fontsource-variable/bricolage-grotesque`, `@fontsource-variable/inter`, `@fontsource/ibm-plex-mono` (500); import only the **latin** subsets in `site.css` so Vite hashes and bundles the woff2 files (served immutable under `/static/dist/assets/`). Remove the Google Fonts `<link>`s and preconnects. Preload the Bricolage woff2 (the H1 font) with a small `{% vite_asset_url %}` lookup in `base.html`. Update the privacy page if it mentions Google |
| 8 | Stable fallbacks | `font-size-adjust: from-font` on `body`, and `cap-height from-font` on `h1, h2`. Fallback stack stays `system-ui`. Check with fonts blocked in DevTools: no jump in the hero |
| 9 | Preact spike, **go/no-go** | Add `preact` + `@preact/preset-vite`, alias `react`, `react-dom`, `react-dom/client` → `preact/compat` (also in Vitest). Keep `@types/react`. **Keep it only if** all island and Studio tests pass unchanged, the designer, stages, mobile bar and photo uploader behave the same in a manual check, and the JS shipped drops by ≥ 50 KB gzipped. Otherwise revert and note why in this file |
| 10 | `content-visibility: auto` | On `#e-prices`, `#e-work`, `#e-faq` and `#e-cta` only (never the hero, designer or stages), each with `contain-intrinsic-size: auto <measured height>`. Measure the heights at 390 and 1280 px first. Then tab through the whole page with the keyboard to confirm nothing is skipped |
| 11 | Lighthouse CI | `@lhci/cli` job in `.github/workflows/ci.yml`: build the frontend, run Django with SQLite, test `/`, `/design/`, `/swimming-pool-cost-kenya/` on the mobile profile. Fail under: performance 90, accessibility 95, SEO 95; JS budget 150 KB gzipped on `/` |

**Status 2026-12-19: built** on `improve/b-speed`. Results (local Lighthouse, phone profile, production build): home 98 / 100 / 100 / 100 (perf / a11y / best practices / SEO), `/design/` 99, cost guide 98; LCP 2.1–2.3 s, CLS 0, TBT 0. JavaScript on the home page 80 KB → 21 KB gzipped (Preact 11 kept: all tests pass unchanged apart from switching to `@testing-library/preact`, and every island checked by hand). No third-party requests.
Changes from the plan:
- #8 uses **cap-height**, not x-height, and a value per font family (`font-size-adjust` inherits): both variable fonts vary x-height by weight/optical size (MVAR `xhgt`), cap-height is fixed, so the loaded fonts render unchanged (checked: identical boxes) while the fallback now matches (fonts blocked: the H1 no longer wraps to an extra line).
- #10 found and fixed a bigger pre-existing problem: the designer and stages islands grew by up to 1,100 px on mount, shifting everything below and making `/#e-faq` links land 1,150 px short. Islands now reserve their space while JS loads (`html.js .island-reserve`, released after 6 s or on failure). `contain-intrinsic-size` values are content heights (padding excluded). Two named breakpoints (`duo` 1100px, `wide` 1140px) match where the islands go side by side; they are in rem so Tailwind orders them after `md`/`lg`.
- #7 has no `@fontsource` CSS imports: hand-written latin-only `@font-face` rules point at the package files. Bricolage (78 KB, with optical sizes) is the biggest font; trimming its weight range is a possible later win.
- HTML compression is reported by Lighthouse only because Django's runserver doesn't compress; Caddy does in production.

**Done when** Lighthouse CI passes, the home page makes no request to Google, and (if Preact stays) the build output shows the drop.

## C. SEO

| # | Change | Files |
|---|---|---|
| 12 | `business_jsonld`: add `image` (the share image now, the logo once supplied) and `logo` when a logo field exists; `priceRange` only when at least one price is set | `core/jsonld.py`, tests |
| 13 | `lastmod` on the project, pool-type and county sitemaps (`updated_at`; add it to `PoolType`/`County` with a migration if missing) | `core/sitemaps.py` |
| 14 | `ItemList` of projects on `/projects/`; `ImageObject` (with `caption` from the photo's alt text) for each project photo | `portfolio/views.py`, `core/jsonld.py` |
| 15 | "Other pools we build" strip on each pool-type page (the other active types), plus a link to the cost guide | `catalog/pool_type.html`, `catalog/views.py` |
| 16 | A "Links for your bios" box in the Studio (Owner only) with ready-made `/design/?utm_source=tiktok&utm_medium=bio` and the X version, each with a copy button | `studio/templates/studio/more.html`, `studio/views.py` |

**Done when** the Rich Results Test passes for `/`, `/faq/`, a project page and a pool-type page on staging (run by hand, results noted in the PR).

**Status (2026-12-19): built on `improve/c-seo`.** Checked locally with a production build: every page's JSON-LD parses, the sitemap has `lastmod` on pool types, projects and counties, the bio-link copy button works on a 390 px phone, and a lead sent from `/` after landing on the TikTok bio link carries `utm_source=tiktok`. pytest 94 (13 new), Vitest 48 (3 new). Lighthouse unchanged (home 98 / 100 / 100 / 100). **Still to do on staging:** the Rich Results Test (it needs a public URL).
Changes from the plan:
- **#12:** `image` is the share image; no `logo` key yet, because there is no logo field until SPBK sends the file. `priceRange` reads "From KSh 2,500,000" from the lowest real starting price, and is left out while none is set ("on request" alone doesn't count).
- **#13:** `updated_at` added to `PoolType` and `County` (migrations `catalog 0002`, `areas 0002`). Photo changes in the Studio (caption, stage, order, before/after, delete) now move the project's `updated_at` too, since the photos are part of its page.
- **#14:** the project photos are one `@graph` of `ImageObject`s (with `width`/`height` when known), not one block each. `/projects/` also gets a breadcrumb.
- **#15:** the "Other pools we build" strip already existed; added the cost-guide link, and the strip's heading now hides when there is only one active type.
- **#16, plus a fix:** UTM tags were read only from the page where the WhatsApp tap happened, so someone arriving from a bio link on `/design/` and then going to another page lost the tag. They are now kept for the tab (`sessionStorage`; a newer tagged visit replaces them), so the bio links are really credited.

## D. Lead flow

| # | Change | Detail |
|---|---|---|
| 17 | Shareable designs | Read and write the designer state to the query string (`shape`, `size`, `x` = extras joined with `,`, plus `l`/`w` from #18) with `history.replaceState`. Unknown values fall back to the defaults. "Share this design" button: `navigator.share` when available, otherwise copy the link and show "Link copied". The server reads the same params on `/design/` so the fallback HTML and the `og:title` match ("An L-shape pool, about 8 × 4 m"). Lead `source` stays `designer`; add `shared=1` to the logged `page_url` when the page was opened from a shared link |
| 18 | Exact metres | After a size is picked, a − / + stepper for length and width (0.5 m steps; length 2–25 m, width 2–12 m, width ≤ length). The plan scales from metres (reuse the approach in `portfolio/plan.py`), the size chip shows "custom" when changed, and the WhatsApp message says "about 9.5 × 4 m". Presets still set both values. Keyboard: the steppers are real buttons with labels ("Longer", "Shorter") and an `aria-live` readout |
| 19 | "Opening WhatsApp…" toast | One small DOM helper in `lib/leads.ts`, called by `logLead` so every WhatsApp click gets it (islands and plain links). Text: "Opening WhatsApp… Didn't open? Call 0714 855 296" (phone from page data, not hard-coded). `role="status"`, auto-hides after 6 s, a close button, no stacking (a second click replaces it) |
| 20 | Compact sticky header on phones | Below `md`: one 56 px row (logo mark + short name, and a "Menu" button). Use `<details>` for the menu so it works without JS; it closes when a link is picked. `position: sticky; top: 0`. Raise every `scroll-mt-4` anchor to `scroll-mt-20`. Desktop stays as it is |
| 21 | Price cards swipe on phones | Below `md`: one row with `scroll-snap-type: x mandatory`, each card 85 % wide so the next one peeks, fading edges (`scrollability-affordance-hints` guide) and a visible "Swipe for more" hint. The cost guide keeps the grid. No JS |
| 22 | Playful 404 | "This pool has been drained." with an SVG of an empty pool shell (blueprint style), and buttons: Design your pool, WhatsApp us, Home. Still returns 404 |

**Done when** a shared link opens the same design, the custom size reaches WhatsApp text and the `Lead` row, the toast appears on every WhatsApp click, the H1 is visible in the first screen at 390 × 844, and Vitest covers 17–19.

**Status (2026-12-19): built on `improve/d-leads`.** All "done when" checks pass: shared links open the same design (also custom sizes), "about 9.5 × 4 m" reaches the WhatsApp text and the `Lead` row (`size` "Custom (9.5 × 4 m)", `page_url` "/design/?shared=1" from a shared link), the toast shows on every WhatsApp click, the H1 starts at 161 px on a 390 × 844 screen, and Vitest has 24 new tests (45 in all); pytest 81 (11 new). Lighthouse unchanged (home 98 / 100 / 100 / 100, CLS 0). Anchors land exactly under the sticky header (80 px) on phones.
Changes from the plan:
- **Menu: popover instead of `<details>`** (the `navbar` guide: one `<nav>` at every size; a popover also opens without JS, and closes on Escape or a tap outside for free). Browsers without popover show the links in the header.
- **Plan drawn to one scale up to 10 × 5 m**, so a plunge pool looks smaller than a large one; bigger pools shrink to fit, with a minimum so 25 × 2 m stays drawable.
- **Share link** always points at `/design/`; `og:url` carries the design so the preview keeps it, `canonical` stays plain `/design/`. The no-JS fallback names the shared design and sends the same WhatsApp text.
- **Toast** is a manual popover in a `role="region"` (from base.html, with the phone number), announced with `ariaNotify()` or a live region; the 6 s timer pauses while it has focus or the pointer.
- **Fixed a phase B bug:** `content-visibility: auto` contains styles, which scoped the section counter (prices read "01"). Deferred sections now count on themselves, and the FAQ/areas section (two numbers) is no longer deferred. A test keeps one number per deferred section.

## E. Signature moments

Each one is CSS-first, sits inside `@media (prefers-reduced-motion: no-preference)`, and shows its finished state otherwise.

| # | Moment | How |
|---|---|---|
| 23 | **Shell fills with water** | Section 04 "From concrete shell to blue water." gets a side-view SVG of a pool shell above the cards. The water `rect` scales from 0 to full on a `view()` timeline as the section scrolls in (`animation-range: entry 10% cover 50%`, `transform: scaleY` from the bottom, so it runs on the compositor). Wrapped in `@supports ((animation-timeline: scroll()) and (animation-range: 0% 100%))`; browsers without it show it full (decorative, so no JS fallback) |
| 25 | **Page transitions** | `@view-transition { navigation: auto }` in `site.css`. Project card photo and project hero share `view-transition-name: project-<slug>` so the photo grows into the hero; everything else cross-fades. Firefox just navigates |
| 26 | **County marquee** | A band under the hero with the 47 county names from the `County` table (already seeded), duplicated once for a seamless loop, `aria-hidden` with a visually hidden sentence "We build in all 47 counties of Kenya" for screen readers. Pauses on hover and focus |
| 27 | **Highlighter swipe** | Coral marker stroke (`background-size` from 0 to 100 %) behind "one conversation." in the H1, once on load, 600 ms |
| 30 | **Splash ripple** | On coral buttons: a ring that scales out and fades on `:active` (pseudo-element, `transform` + `opacity`) |

**Done when** each moment is checked with reduced motion on and off, and Lighthouse performance is unchanged (±2).

**Status (2026-12-19): built on `improve/e-moments`.** Each moment was checked in Chromium at 390 px and 1280 px with motion on, with reduced motion, and as a "lite" device (data saver): with motion on, the water rises from empty to full as the section scrolls in, the marquee moves and pauses, the marker draws once, and the ripple spreads on release; in both still versions nothing moves and each shows its finished state. Lighthouse unchanged (home 98 / 100 / 100 / 100, LCP 2.1 s, CLS 0). pytest 102 (8 new), Vitest 52 (4 new).
Changes from the plan:
- **"Lite" devices:** a line in `base.html`'s first script adds `html.lite` for data saver, 2G, or 2 GB RAM / 2 cores or less. Every moment treats it like reduced motion (the rule at the top of this plan); page transitions run with no animation there.
- **#23** sits in section 04 above the cards as planned; the water `rect` is clipped to the shell, so its flat surface rises from the deep end. The section's reserved height (`--cv-h`) grew by the figure: 140 px on phones, 172 px from `md`.
- **#25:** the card's morph name is set from script at `pageswap` (and on the way back at `pagereveal`), on the one tapped card only, never as an inline `style` in the HTML, so the CSP in phase F needs no `unsafe-inline` for styles. The project page waits for its photo with `<link rel="expect" blocking="render">`; the photo is cropped, not squashed, between the 4:5 card and the wide hero. A test checks that public pages have no inline styles.
- **#26** has a pause button as well as pausing on hover and focus (WCAG 2.2.2: anything that moves for more than 5 seconds needs a way to stop it). The button shows only when the band moves. The names come from the `County` table (all 47).
- **#27:** the marker is a stroke under the words (0.11 em), not a full highlight, so the aqua words keep their contrast on navy.
- **#30:** the ring snaps in while pressed and spreads out as the button is released (a CSS transition, so a quick tap still shows it). In the still versions the ring shows while pressed, with no motion.

## F. Studio and security

| # | Change |
|---|---|
| 31 | Test photo upload from a real iPhone (HEIC) and an Android phone on staging. If HEIC gets through unconverted, add `pillow-heif` and accept `HEIF` in `studio/images.py` |
| 32 | Studio home: under "Leads by source", a second bar list "Where they came from" grouped by `utm_source` (TikTok / X / other / direct) |
| 34 | Content-Security-Policy with Django's built-in CSP middleware, **report-only first**: `default-src 'self'`; `script-src 'self'` + Plausible host + nonce for the inline Plausible stub; `style-src 'self'`; `img-src 'self' data:` + media host; `connect-src 'self'` + Plausible; `frame-ancestors 'none'`. Vite's dev server needs its origin added only when `DJANGO_VITE_DEV_MODE` is on. Switch to enforcing after a week with no reports on staging |
| 35 | Caddy: `X-Frame-Options DENY` in the shared `header` block (covers `/media/`) |
| 36 | HSTS: keep it in Caddy (already one year), set Django's `SECURE_HSTS_SECONDS` to 0 explicitly with a comment pointing to the Caddyfile, and note it in `deploy/README.md` |

**Done when** the CSP report-only header is live on staging with no violations from normal use of the site and the Studio.

**Status (2026-12-19): built on `improve/f-hardening`.** Checked locally with a production build and the production policy: the public pages (designer, share, menu, toast, county band, 404), every Studio page, a real photo upload through the phone uploader, 2-step setup with its QR code and the dev admin produced **no CSP violations**. A deliberate inline script showed the chain works: the browser reported it, and `/csp-report/` logged one line. Lighthouse unchanged (home 98 / 100 / 100 / 100). pytest 118 (16 new), Vitest 52. **Still to do on staging:** a week of report-only, then `CSP_ENFORCE=1`; #31 on a real iPhone and Android phone.
Changes from the plan:
- **#31:** no `pillow-heif` yet, as planned (it waits for the phone test). What I found: iPhones should be fine (iOS hands the page a JPG for `accept="image/*"`, and the uploader re-encodes on the phone anyway). A HEIC only reaches the server from a browser that can't decode it (Chrome on some Samsungs); it is now recognised from its bytes and the owner is told how to switch the camera to JPG, instead of "isn't a photo we can read".
- **#32:** "Where they came from" groups `utm_source` into TikTok (`tiktok`), X (`x`, `twitter`), Other and Direct (no tag), last 7 days, Owner only. Both bar lists now share `studio/_bars.html`, drawn in SVG with a `width` attribute instead of `style="width: …"`: the one inline style that the policy would have blocked.
- **#34:** the policy lives in `spbk/csp_policy.py`. `style-src 'self'` with no exceptions: no page has a `style` attribute (tests check public and Studio pages), and islands set styles from script, which CSP allows. `script-src` uses the per-request nonce on the two inline scripts in `base.html`; JSON-LD needs none. Added `form-action 'self'`, `base-uri 'none'`, `object-src 'none'`, and `report-uri /csp-report/`: an endpoint that logs one line per report (no query strings, at most 20 a minute per IP, body never stored). `CSP_ENFORCE=1` switches to enforcing; `MEDIA_HOST` allows photos from object storage. In Vite dev mode only, the dev server and `'unsafe-inline'` are allowed.
- **#35:** Caddy's header block uses `defer`, so its headers replace any the app also sends: no header is ever sent twice (this was already true for `nosniff`).
- **#36:** `SECURE_HSTS_SECONDS` is fixed at 0, no longer read from `.env`; the `SECURE_HSTS_SECONDS=31536000` line is gone from the deploy steps, which now have a "Security headers" step.

---

## Decisions (defaults used unless you say otherwise)

| Question | Default |
|---|---|
| Cache for the throttle | `DatabaseCache`: no new service. Move to Redis only if something else needs it |
| Preact | Spike in phase B, kept only if the go/no-go above passes |
| Share image | Static, made once from Direction E; swapped for one with the logo when SPBK sends it |
| Marquee | Counties only; no client names or numbers until SPBK confirms them |

## Still needed from SPBK (unchanged)

Logo file, finished photos and short clips, starting prices, pool count and years in business (for #28), NCA number, Google profile. None of them block phases A–F.
