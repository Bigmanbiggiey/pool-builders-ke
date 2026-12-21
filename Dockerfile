# --- 1. Build the React islands and Tailwind CSS ---
FROM node:22-alpine AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
# Tailwind scans the Django templates for class names.
COPY backend/templates /app/backend/templates
RUN npm run build

# --- 2. Django app ---
FROM python:3.12-slim AS app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app/backend
RUN useradd --create-home --uid 1000 spbk
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ ./
COPY --from=frontend /app/backend/static/dist ./static/dist
RUN DJANGO_SECRET_KEY=build-only DJANGO_DEBUG=0 DJANGO_VITE_DEV_MODE=0 python manage.py collectstatic --noinput -v0 \
 && mkdir -p /app/media /app/private && chown -R spbk /app/media /app/private
USER spbk
EXPOSE 8000
CMD ["sh", "-c", "python manage.py migrate --noinput && gunicorn spbk.wsgi:application --bind 0.0.0.0:8000 --workers 3 --access-logfile -"]
