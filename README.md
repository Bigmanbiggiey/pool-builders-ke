# SPBK website

Website for Swimming Pool Builders Kenya Ltd, direction E ("Blueprint × Splash").
Django serves every page as HTML; React islands (Vite + TypeScript) add the interactive parts.
The islands are written against React's API but run on Preact (`preact/compat`, about 60 KB less JavaScript);
tests use `@testing-library/preact`. Fonts are self-hosted from `@fontsource` packages (no Google requests).
Plan and decisions: [PLAN.md](PLAN.md). Deployment: [deploy/README.md](deploy/README.md).

## Run it locally

Needs Python 3.12, Node 22+, Docker.

```bash
cp .env.example .env
docker compose -f docker-compose.dev.yml up -d          # Postgres on localhost:5433

cd backend
python -m venv .venv && .venv/Scripts/pip install -r requirements-dev.txt   # (bin/ on macOS/Linux)
.venv/Scripts/python manage.py migrate                   # also seeds counties, stages, pool types, FAQ
.venv/Scripts/python manage.py createsuperuser
.venv/Scripts/python manage.py runserver                 # http://localhost:8000

cd ../frontend
npm install
npm run dev                                              # Vite on :5173 serves the islands to Django
```

**Studio** (SPBK's admin): http://localhost:8000/studio/. For local test accounts run
`python manage.py seed_dev_studio` (debug only). It creates an Owner and an Editor with 2-step login set up
and writes their details to `backend/dev-credentials.txt` (git-ignored).

**Dev admin** (Django admin, dev team only): `/<DJANGO_ADMIN_PATH>` (default `dev-admin/` locally).
Only superusers who have passed 2-step login can open it. Create one with `createsuperuser`, then sign in
through `/studio/login/`, which sets up 2-step on first use.

## Checks

```bash
cd backend && .venv/Scripts/python -m pytest           # pages, leads API, visibility rules, JSON-LD
cd frontend && npm run lint && npm run typecheck && npm test && npm run build
```

CI runs the same on every push (`.github/workflows/ci.yml`), plus Lighthouse on the production build
(phone profile; fails under performance 90, accessibility 95, SEO 95, CLS 0.1, or 150 KB of JS).
Run it locally: build the frontend, start `sh tools/lighthouse-serve.sh` (set `PYTHON` to the venv's python,
and on Windows `LIGHTHOUSE_DB` to a writable path), then `npx @lhci/cli@0.15 autorun`.

## Access levels

| | Dev team (superusers) | Owner | Editor |
|---|---|---|---|
| Django admin | ✅ only these | ❌ | ❌ |
| Leads, Team | ✅ | ✅ | ❌ |
| Projects, prices, site details, FAQ, testimonials, areas | ✅ | ✅ | ✅ |
| Delete projects/photos | ✅ | ✅ | ❌ (can unpublish) |

Every account needs 2-step login (authenticator app + backup codes). 5 wrong passwords lock the account
for 15 minutes. The daily lead digest (`send_lead_digest`, run at 07:00 by the `scheduler` service) goes to
Owners only on days with something new. Details: [PLAN-ADMIN.md](PLAN-ADMIN.md).

## How content works

- **Business facts** (NCA number, Google rating, warranty, address, email) live in *Site settings*.
  An empty field hides its block on the site. Nothing is ever shown as a placeholder.
- **Prices** are per pool type. With no price, the card says "Free quote" and links to WhatsApp.
- **FAQ** answers that SPBK hasn't confirmed are seeded as unpublished drafts (marked `DRAFT for SPBK`).
- **Projects** appear once published. Until then the home page links to SPBK's real TikTok build videos.
- **County pages** (`/swimming-pool-builders/<county>/`) exist only for counties marked *published*.
- **Testimonials** can only be published once *consent given* is ticked.

## Layout

```
backend/   Django: core (settings, home, SEO), catalog (pool types, stages), portfolio (projects),
           areas (47 counties), faq, leads (WhatsApp lead log + API), templates/
frontend/  src/islands (PoolDesigner, BuildStages, MobileCTA, project islands),
           src/kit (copied from ../ui-kit @760a7ba), src/lib (messages, leads, designer geometry)
deploy/    Caddyfile (behind Cloudflare), deployment guide
```

## Leads

Every WhatsApp button records the *intent* (source, pool type, choices, county typed, page, UTM tags)
at `POST /api/leads/`, then opens WhatsApp. No names or phone numbers are stored. The same click is sent
to Plausible as a `WhatsApp` event with a `source` property. Leads are listed in the admin with a status
and a CSV export.
