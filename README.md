# SPBK website

Website for Swimming Pool Builders Kenya Ltd, direction E ("Blueprint × Splash").
Django serves every page as HTML; React islands (Vite + TypeScript) add the interactive parts.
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

Admin: http://localhost:8000/admin/ (site settings, prices, projects, FAQ, counties, leads).

## Checks

```bash
cd backend && .venv/Scripts/python -m pytest           # pages, leads API, visibility rules, JSON-LD
cd frontend && npm run lint && npm run typecheck && npm test && npm run build
```

CI runs the same on every push (`.github/workflows/ci.yml`).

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
