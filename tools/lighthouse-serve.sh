#!/usr/bin/env sh
# Serve the built site the way production does (DEBUG off, WhiteNoise, compressed static files) on
# :8000 for Lighthouse CI. Needs the frontend built first (cd frontend && npm run build).
# Uses a throwaway SQLite database, so it never touches real data. No --insecure: static files must
# come through WhiteNoise (compressed, cached) as in production, not runserver's own handler.
set -e
cd "$(dirname "$0")/../backend"
export DJANGO_DEBUG=0
export DJANGO_SECRET_KEY=lighthouse-only
export DJANGO_ALLOWED_HOSTS=localhost,127.0.0.1
export DJANGO_VITE_DEV_MODE=0
export SITE_URL=http://localhost:8000
export DATABASE_URL="sqlite:///${LIGHTHOUSE_DB:-/tmp/spbk-lighthouse.sqlite3}"
PY="${PYTHON:-python}"
"$PY" manage.py migrate --noinput -v0
"$PY" manage.py collectstatic --noinput -v0
exec "$PY" manage.py runserver 127.0.0.1:8000 --noreload
