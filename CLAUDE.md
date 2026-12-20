# Swimming Pool Builders Kenya (SPBK) — client project

Potential client. Kenyan swimming-pool construction company that today lives on TikTok and X.
Scope: a website. **Direction E (Blueprint × Splash) approved 2026-12-17.** Stack: Django + React-TypeScript + PostgreSQL (islands run on Preact via `preact/compat` since 2026-12-19: same React API, ~60 KB less JS).
Build plan: `PLAN.md` (Django templates + React islands via django-vite; Django admin as CMS; leads logged then sent to WhatsApp).
Competitor research: `research/pool-builder-websites-2026-12-17.md`.
Build started 2026-12-17: code in `backend/` + `frontend/`, how to run in `README.md`. Hosting VPS + Cloudflare, analytics Plausible.
Admin plan: `PLAN-ADMIN.md` — decided 2026-12-18: custom mobile-first "Studio" at /studio/; access levels dev team (superusers, only ones allowed in Django admin) → Owner (full Studio) → Editor (projects, pools/prices, site details, FAQ etc.; no leads/team); 2FA for all; daily 07:00 email digest.
Improvements: `IMPROVEMENTS.md` (36 items from a dev-toolkit audit, 2026-12-19) → build plan `PLAN-IMPROVEMENTS.md` (approved 2026-12-19, phases A–F).
Rule in code: unconfirmed facts are empty fields / unpublished drafts and their blocks stay hidden. Never seed an invented price, number or claim.

## Design canvas

https://claude.ai/artifact/ESVn315xXbmhUjQ9UcCLEK (created 2026-12-15) — `Main.dc.html` (desktop home), `Mobile.dc.html`.
Direction E (`E-BlueprintSplash.dc.html`, page `e`) is the approved one: A's navy/blueprint grid + D's Bricolage, turquoise, coral CTA (#FF6A4D), rounded shapes; signature "Draw your pool" plan with metre dimensions → WhatsApp. Desktop only so far — mobile artboard still to design.
Earlier directions, one canvas page each (2026-12-15): A `Main`/`Mobile` (blueprint & blue water),
B `B-NightSwim` (dark luxury, brass, Bodoni Moda), C `C-SiteBoard` (concrete + safety yellow, Anton, TikTok build log),
D `D-Splash` (friendly turquoise/coral, Bricolage, "design your pool" configurator). Only A has a mobile artboard.
Direction A look: "blueprint & blue water" — navy #0B1D2C, pool blue #1570C0, aqua #66D4E8, concrete #F2F1EC; Archivo headings, Inter body.
`../ui-kit` reuse for the build (reviewed at commit 760a7ba, 2026-12-17) is mapped in `PLAN.md` §5: copy folders, don't depend on it.

## Sources (read in Chrome, 2026-12-15)

- TikTok: https://www.tiktok.com/@poolbuilderske — 8,122 followers · 42.1K likes · 48 videos
- X: https://x.com/PoolbuildersKe — 2,520 followers · 5,746 posts · joined Nov 2022
- Anything in `[BRACKETS]` elsewhere in this project is unconfirmed — never invent a value for it.

## Business facts (confirmed)

| Item | Value |
|---|---|
| Legal / trading name | Swimming Pool Builders Kenya Ltd · short form **SPBK** |
| Phone / WhatsApp | 0714 855 296 → international `254714855296` |
| Coverage | "All 47 counties in Kenya" (nationwide) |
| Tagline | "Luxury Crafted. Dreams Delivered." |
| Website in captions | `poolbuilders.co.ke` — **domain does not resolve (NXDOMAIN, 2026-12-15).** They advertise a site that doesn't exist. |
| Logo | Blue dolphin/wave mark with "Swimming Pool Builders Kenya" wordmark (seen on X avatar/banner). Get the original file from the client. |
| Not stated anywhere | Physical address/office, email, prices, years in business, project count, team. Keep `[BRACKETED]`. |

TikTok bio, exact: "Custom Swimming Pool Builders 🇰🇪 / Luxury • Commercial • Residential / Design • Build • Finish / 📞 WhatsApp: 0714 855 296"

X bio, exact: "Swimming Pool Builders Luxury swimming pools • Jacuzzis • Commercial & residential From design to completion — done right, from day one 📩 DM for consultations" (category: Swimming Pool & Hot Tub Service)

## Services (from bios + captions)

Residential pools · hotel / commercial pools · infinity pools · family pools · jacuzzis/hot tubs ·
renovations · filtration systems · pool plumbing · "luxury outdoor spaces" · custom design.
Free quote offered ("Call or WhatsApp us for a free quote"). Free consultation mentioned.

## Owner's own phrases (reuse as copy, exact wording)

- "Your dream pool starts with one conversation."
- "We design, excavate, build and finish, from start to splash."
- "From concrete shell to beautiful blue-water luxury." · "we turn spaces into experiences."
- "YOUR DREAM. OUR EXPERTISE. LET'S BUILD!" · "WE BUILD IT. WE DELIVER IT."
- "every stage matters when building a pool that is made to last."
- "Walls rising. Strength taking shape." · "From excavation to the final finish, SPBK builds pools that are made to last."
- "From design to completion — done right, from day one"
- "Your dream pool starts with the right builder."

## Content notes

Videos are mostly build-progress clips (excavation → hardcore → steel → walls → plaster → fill), most with
hashtag-only captions. Process storytelling is their strongest material — a "how we build" stage timeline fits.

Top TikTok videos by views (`https://www.tiktok.com/@poolbuilderske/video/<id>`):
- `7688774822658100498` — 9.4K
- `7700454006862204161` — 3.7K (excavation)
- `7687818303175150866` — 3.4K
- `7682739122926046471` — 2.8K
- `7692421557381025032` — 2.4K
- `7708976687869955349` — "POV: You thought building a swimming pool was just digging a hole" (shell → finished)
- `7684173740241865992` — "Filling up another dream pool 💦"

## Opportunity

- Their advertised domain is dead → every caption sends people to a site that doesn't load.
- No portfolio, no process page, no quote form, no service-area info anywhere outside social media.
- High-ticket service: leads matter more than traffic. A quote-request flow → WhatsApp is the core job.

## Related projects (same studio, same patterns)

`../pet-point` (Astro + Tailwind, TikTok-only client → first website, design canvas first), `../kims-cargo`, `../imperial-deliveries`, `../ui-kit`.
