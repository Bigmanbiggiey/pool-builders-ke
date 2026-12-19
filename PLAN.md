# SPBK website: build plan for direction E (Blueprint × Splash)

**Status 2026-12-17:** phases 2–7 built in code (see README.md). Hosting: VPS + Cloudflare. Analytics: Plausible. Architecture: islands (confirmed). Still open: phase 1 (mobile artboard of E on the canvas), real-device phone testing, all client content (§7), launch (phase 8).

Approved 2026-12-17. Design: canvas page E, https://claude.ai/artifact/ESVn315xXbmhUjQ9UcCLEK#page-e
Stack: **Django + React (TypeScript) + PostgreSQL**.

## 1. Architecture decision

**Django serves every page as HTML. React (Vite + TypeScript) adds the interactive parts as "islands" mounted into those pages.**

Why not a React single-page app with a Django API:
- Most of the site's value is search traffic: area pages ("swimming pool builders Mombasa"), the cost guide ("how much does a pool cost in Kenya"), FAQ and projects. Those need full HTML on first load, with meta tags and JSON-LD. Django templates give that with no Node server to run.
- Visitors are mostly on phones and mobile data. Islands mean only the interactive sections load JavaScript. The rest of the page is plain HTML and CSS.
- Django admin becomes the client's CMS for free: prices, projects, FAQ, counties, leads.

| Layer | Choice |
|---|---|
| Pages, routing, SEO, admin/CMS | Django 5.x templates + Django admin |
| Interactive islands | React 19 API + TypeScript, built by Vite, loaded through `django-vite` (manifest). Runs on Preact via `preact/compat` since 2026-12-19 (PLAN-IMPROVEMENTS.md, phase B) |
| Styling | Tailwind CSS 4 with E's design tokens, shared by the templates and the islands (same as `../ui-kit`) |
| API (small) | Django REST Framework: lead logging only (plus anything an island cannot get from the page) |
| Database | PostgreSQL 16 |
| Media | S3-compatible object storage (e.g. Cloudflare R2), resized to responsive AVIF/WebP |
| Runtime | Docker Compose on one VPS: gunicorn + Postgres + Caddy (TLS), with a CDN in front |

Islands get their data from the page through `{{ data|json_script }}`, so they need no extra request.

## 2. Repository layout

```
pool-builders-ke/
  backend/
    spbk/                # settings (base/dev/prod), urls, wsgi
    core/                # SiteSettings singleton, home + static pages, sitemap, JSON-LD
    catalog/             # PoolType, BuildStage, Extra
    portfolio/           # Project, ProjectImage, Testimonial, NamedClient
    areas/               # County (all 47 seeded), area pages
    faq/                 # FAQ
    leads/               # Lead + DRF endpoint + admin pipeline
    templates/  static/
  frontend/
    src/islands/         # PoolDesigner, BuildStages, ProjectPlan, ProjectStages, mount.ts
    src/kit/             # copied from ../ui-kit @760a7ba: StickyCTA, BlueprintReveal, BeforeAfter,
                         #   ProcessTimeline, InstantQuote/quote.ts, hooks/, lib/ (see §5)
    src/lib/messages.ts  # WhatsApp message text per lead source (links via kit whatsappHref)
    src/styles/tokens.css
  docker-compose.yml  Caddyfile  .github/workflows/ci.yml
```

## 3. Data model (Postgres)

Every business fact that is still `[BRACKETED]` on the canvas becomes an **optional field**. Templates hide a block whose field is empty. **No brackets or invented numbers ever reach production.**

| Model | Key fields |
|---|---|
| `SiteSettings` (one row) | phone, whatsapp_intl (`254714855296`), email?, address?, hours?, nca_reg_no?, google_rating?, google_review_count?, google_profile_url?, warranty_text?, tiktok_url, x_url |
| `PoolType` | name, slug, blurb, typical_size, price_from_kes?, price_on_request, build_time?, tint (aqua/coral/sand), order, active |
| `BuildStage` | order (1–8), title, description, typical_duration? |
| `Extra` | name (Jacuzzi, Steps, Lights, Deck…), order: drives the designer |
| `County` | name, slug, region, intro?, has_page (only published when it has content or a project) |
| `Project` | title, slug, county→, pool_type→, length_m?, width_m?, weeks_on_site?, story, completed_on?, tiktok_url?, featured, published |
| `ProjectImage` | project→, image, stage (shell/steel/…/finished), is_before, is_after, alt |
| `Testimonial` | name, county→, pool_type→, quote, video?, consent_given (required to publish) |
| `NamedClient` | name, logo?, permission_given |
| `FAQ` | question, answer, order, show_on_home |
| `Lead` | source (designer / price_row / project / garden_photo / cta / area_page), pool_type, shape, size, extras (JSON), county_text, page_url, utm_*, message_text, status (new / contacted / site_visit / quoted / won / lost), notes, created_at |

**Leads and privacy.** A WhatsApp click cannot be confirmed, so the site logs the *intent*: the island POSTs to `/api/leads/` and then opens `wa.me`. It stores no name or phone number; those arrive in WhatsApp. This keeps personal data under the Kenya Data Protection Act 2019 to a minimum. It still needs a short privacy page. Rate-limit the endpoint and add a honeypot field. The admin gets a simple list of leads with a status filter and a CSV export.

## 4. Pages and URLs

| URL | Content |
|---|---|
| `/` | E home: hero, designer, how we build, prices, projects, trust, areas, FAQ, CTA |
| `/design/` | designer full-screen (shareable link for TikTok/X bios) |
| `/swimming-pool-cost-kenya/` | cost guide: price table, what changes the price, approvals, FAQ (main SEO page) |
| `/pools/<pool-type>/` | infinity, family, plunge, commercial, jacuzzi, renovation |
| `/projects/` · `/projects/<slug>/` | gallery filtered by type and county · project story with stage photos, before/after, TikTok link, "I want one like this" |
| `/swimming-pool-builders/<county>/` | area page: local projects, travel/coverage note, CTA (only for counties that have content) |
| `/faq/` · `/contact/` · `/privacy/` | |
| `sitemap.xml` · `robots.txt` | JSON-LD: `HomeAndConstructionBusiness`, `FAQPage`, `BreadcrumbList`, `Service` |

## 5. React islands and what comes from `../ui-kit`

Reviewed 2026-12-17 at ui-kit `760a7ba`: 85 components, 113 tests passing, type check clean. The newest batch (7) is five logo-design pieces; none of them fits SPBK. The kit is not an npm package: **copy only the folders listed here**, plus `kit/hooks/` and `kit/lib/`, into `frontend/src/kit/`. Note the commit in a comment so later updates can be diffed.

**Match the kit's toolchain** in `frontend/`: React 19.3, TypeScript ~7.0, Vite 8, Tailwind 4.3, Vitest 5, oxlint. Tailwind must also scan `backend/templates/**/*.html` (`@source`), so classes used in the Django templates get compiled.

### Use (v1)

| Kit piece | Where in E | How |
|---|---|---|
| `lib/whatsapp.ts`: `whatsappHref`, `normalizeKenyanPhone` | Every WhatsApp link | Replaces the planned `whatsapp.ts`. Our `messages.ts` only builds the text per source (designer, price row, project, garden photo). |
| `hooks/`: `useDeviceTier`, `usePrefersReducedMotion`, `useInView`, `useScrollProgress` | All islands | Low tier / data saver / reduced motion get still versions. |
| `StickyCTA` | Mobile Call + WhatsApp bar | `hideWhileVisible` = the designer and the closing CTA, so it never covers them. `accent="#FF6A4D"`. |
| `InstantQuote/quote.ts` (logic only) | `PoolDesigner` state | `QuoteGroup` (shape = one, size = one, extras = many), `toggleOption`, `defaultSelection`. Write our own summary: `quoteSummary` always adds an "Estimate:" line, and SPBK has no prices yet. When prices exist, `quoteTotal` can show "from KSh …". |
| `BlueprintReveal` | Project detail pages: the pool's plan draws itself, with metre labels (`labels`) | Pool outline paths built from `length_m × width_m`. With reduced motion, the finished plan shows straight away. |
| `BeforeAfter` | Project detail: shell vs finished | Native range input (keyboard and screen-reader friendly). Shown only when a project has both photos. |
| `ProcessTimeline` | Project detail: that project's stages, with its photos as `media` | |

### Build ourselves (no kit match)

| Island | Why custom |
|---|---|
| `PoolDesigner` | E's plan view with dimension lines is specific to E. Build it as **one SVG** and reuse the `quote.ts` logic above. |
| `BuildStages` (home) | E uses a click-through 8-stage section with Previous/Next buttons. `ExplodedView` is scroll-driven layers, which is a different interaction. It is a small SVG, so it has no low-tier swap: reduced motion turns off the fades, and without JS the server-rendered stage list shows. |

FAQ: `<details>/<summary>`, no JavaScript. Price rows and project cards: plain links plus a tiny script that logs the lead.

### Later (once content exists)

| Kit piece | Use | Waits for |
|---|---|---|
| `CinematicVideoHero` pattern | 5–10 s muted fill-up clip inside E's blob hero; never loads on low tier or data saver | A short clip from SPBK's TikTok footage (≤ 3 MB) |
| `LogoMarquee` | Named-clients strip (hotels, schools) | Client permission and logos |
| `NumberTicker` | Pools completed, years in business | Real numbers from SPBK |
| `ExpandGallery` | Projects page: thumbnail opens full screen | ≥ 8 projects with good photos |
| `HotspotPicker` | Pool-type pages: tap the jacuzzi, lights or deck on a finished pool to see what it is and ask on WhatsApp | Prices for extras |
| `ExplodedView` | Cost guide: "what you're paying for", layer by layer | Layer art for the pool |

### Not for this site

3D and WebGL pieces (`Product3DHero`, `RouteGlobe`, `PlanetHero`, `ShaderReveal`, `LiquidBackground`), cursor and pointer effects, `UiSound`, `PlayableHero`, the logo-design batch, `LiveActivityFeed` (only real bookings may be shown, and there's no data), and `TestimonialTunnel`/`ImageTube` (too heavy for the few testimonials SPBK will have at launch).

The kit's own README says crawlers don't run JavaScript. This plan already handles that: Django sends the full copy, prices, FAQ and JSON-LD as HTML, and the kit components only add interaction on top.

## 6. Phases

Rough effort for one developer. Phases 2 and 3 can overlap.

| # | Phase | Output | Effort |
|---|---|---|---|
| 0 | **Client inputs + domain** (starts now, runs in parallel) | see §7 | — |
| 1 | **Mobile design of E** on the canvas | Mobile artboard: designer, stages, sticky CTA | 1–2 days |
| 2 | **Foundation** | Repo, Docker Compose, Django + Postgres, Vite + TS + Tailwind tokens, django-vite, CI (lint, type check, tests), staging server | 2–3 days |
| 3 | **Content model + admin** | Models above, migrations, admin, seed data (47 counties, 8 stages, pool types, draft FAQ) | 2–3 days |
| 4 | **Templates (mobile first)** | Base layout, nav, footer and every home section as template partials; empty fields hidden | 4–5 days |
| 5 | **Islands + leads** | PoolDesigner, BuildStages, StickyCTA, `/api/leads/`, lead admin | 4–5 days |
| 6 | **Inner pages** | Cost guide, pool-type pages, projects list/detail, area pages, contact, privacy | 4–5 days |
| 7 | **SEO, performance, accessibility** | Meta + JSON-LD, sitemap, image pipeline, Lighthouse mobile ≥ 90, WCAG 2.1 AA pass | 2–3 days |
| 8 | **Launch** | DNS + TLS, Search Console, analytics, 404s/redirects, admin handover to SPBK | 1–2 days |

Total: about **4–6 weeks**, depending mostly on how fast the client sends content.

**Done means:**
- Every CTA opens WhatsApp with the right message and creates a `Lead`.
- No `[BRACKET]` text is visible.
- Pages pass mobile Lighthouse ≥ 90.
- JavaScript on the home page is ≤ 150 KB gzipped.
- The client can change a price or add a project in the admin without a developer.

## 7. Needed from SPBK (blocks launch, not the build)

1. **Domain `poolbuilders.co.ke`**: it does not resolve today. Find out who registered it, or register it, and get the DNS login. Their captions already advertise it.
2. Logo file (vector).
3. Photos and clips per project: shell vs. finished pairs, county, size, weeks on site.
4. Starting prices per pool type, and typical build times.
5. NCA registration number, warranty terms, named clients (with permission), testimonials (with consent).
6. Google Business Profile: create or claim it, so the site can show a real rating and review count.
7. Office address, hours, email. Whether the site visit is free. Which approvals SPBK handles. Maintenance plans.
8. Who answers the WhatsApp line, and how quickly. Leads go there.

## 8. Testing

- **Backend:** pytest-django tests for models, the visibility rules (empty field → block hidden), the lead endpoint (validation, rate limit, honeypot), sitemap and JSON-LD.
- **Frontend:** Vitest + Testing Library tests for `messages.ts` (message text per source, URL encoding through `whatsappHref`), PoolDesigner state, BuildStages keyboard use.
- **End to end:** a Playwright smoke test on staging: home → designer → WhatsApp link correct and lead recorded, on a phone-sized viewport.

## 9. Decisions to confirm

- **Islands vs. SPA.** This plan uses islands, for SEO and speed. A full single-page app with server rendering is possible, but needs a Node server next to Django.
- **Hosting.** One VPS with Docker and a CDN in front. Or name an existing provider.
- **Analytics.** Privacy-friendly (Plausible / Umami) or GA4. Either way, WhatsApp clicks are tracked per source.
