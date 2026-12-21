# Deploying SPBK (one VPS + Cloudflare)

1. **Domain.** `poolbuilders.co.ke` must be registered and its nameservers pointed to Cloudflare.
   (On 2026-12-15 the domain did not resolve at all.)
2. **Cloudflare.**
   - Add `A` records for `poolbuilders.co.ke` and `www` → the VPS IP, **proxied** (orange cloud).
   - SSL/TLS → mode **Full (strict)**.
   - SSL/TLS → Origin Server → create an Origin Certificate for both names.
     Save it on the server as `deploy/certs/origin.pem` and `deploy/certs/origin.key`. Never commit these.
   - Caching → leave defaults. `/static/` files have hashed names, so they can be cached for a long time.
3. **VPS firewall.** Allow SSH from your own IP only. Allow 80/443 **only from Cloudflare's IP ranges**
   (https://www.cloudflare.com/ips/). The app trusts the `CF-Connecting-IP` header for rate limits only
   because of this rule.
4. **Server.** Install Docker. Clone the repo, then `cp .env.example .env` and set:
   `DJANGO_SECRET_KEY` (long random), `DJANGO_ALLOWED_HOSTS=poolbuilders.co.ke,www.poolbuilders.co.ke`,
   `CSRF_TRUSTED_ORIGINS=https://poolbuilders.co.ke`, `SITE_URL=https://poolbuilders.co.ke`,
   `POSTGRES_PASSWORD` (long random), `PLAUSIBLE_DOMAIN=poolbuilders.co.ke`,
   `DJANGO_ADMIN_PATH` (an unguessable path; share it only within the dev team), and the `EMAIL_*` settings
   for the sending service (without them, emails are only printed in the `web`/`scheduler` logs).
5. **Run.** `docker compose -f docker-compose.prod.yml up -d --build`
   then `docker compose -f docker-compose.prod.yml exec web python manage.py createsuperuser` for each dev-team member.
   Sign in at `/studio/login/` to set up 2-step login, then open the dev admin path.
   **Owner account:** in the dev admin, create a user (username = their email), add it to the **Owner** group,
   leave *staff status* and *superuser* off. They set up 2-step login on first sign-in and can invite Editors
   from Studio → Team.
6. **Plausible.** Add the site `poolbuilders.co.ke` in Plausible and create goals for the custom events
   **WhatsApp** and **Call** (each carries a `source` property).
7. **Backups.** The `backup` service writes a daily `pg_dump` to `./backups` and keeps 14 days.
   Copy that folder off the server too (e.g. to object storage); a backup on the same disk is not enough.
   The `media` volume (project photos, saved designs' pictures) and the `private` volume (the builder's
   survey PDFs and site photos on leads, never served by Caddy) aren't in the dump: back them up too.
8. **Security headers.** Caddy sends HSTS (one year), `X-Frame-Options: DENY`, `nosniff`, the referrer
   and permissions policies for every response, `/media/` included (`deploy/Caddyfile`). HSTS is set
   **only** there: Django's `SECURE_HSTS_SECONDS` is fixed at 0 so the two can't disagree (an old
   `SECURE_HSTS_SECONDS` line in `.env` is ignored). Django sends the Content-Security-Policy:
   - It starts **report-only**. Browsers POST violations to `/csp-report/`; each one is a
     `CSP violation: …` line in the `web` logs (`docker compose -f docker-compose.prod.yml logs web | grep CSP`).
   - Use the site and the Studio normally for a week (designer, WhatsApp buttons, photo upload, 2-step
     setup, dev admin). With no reports, set `CSP_ENFORCE=1` in `.env` and restart `web`.
   - Photos served from another host (object storage): set `MEDIA_HOST=https://…` so they're allowed.
9. **After launch.** Submit `https://poolbuilders.co.ke/sitemap.xml` in Google Search Console.
