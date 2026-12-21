"""Django settings for the SPBK website. All environment-specific values come from env vars."""

import os
from pathlib import Path

import dj_database_url

from spbk.csp_policy import build_policy

BASE_DIR = Path(__file__).resolve().parent.parent
REPO_DIR = BASE_DIR.parent


def _load_dotenv(path: Path) -> None:
    """Read KEY=VALUE lines from a .env file without overriding real env vars."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())


_load_dotenv(REPO_DIR / ".env")


def env_bool(name: str, default: bool = False) -> bool:
    return os.environ.get(name, "1" if default else "0").lower() in {"1", "true", "yes", "on"}


def env_list(name: str, default: str = "") -> list[str]:
    return [v.strip() for v in os.environ.get(name, default).split(",") if v.strip()]


DEBUG = env_bool("DJANGO_DEBUG")
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "")
if not SECRET_KEY:
    if DEBUG:
        SECRET_KEY = "dev-only-insecure-key"
    else:
        raise RuntimeError("DJANGO_SECRET_KEY must be set when DEBUG is off")

ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")
CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS")
SITE_URL = os.environ.get("SITE_URL", "http://localhost:8000").rstrip("/")

INSTALLED_APPS = [
    "spbk.apps.DevAdminConfig",  # Django admin, locked to the dev team (superusers)
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "django.contrib.sitemaps",
    "django.contrib.humanize",
    "rest_framework",
    "django_vite",
    "core",
    "catalog",
    "portfolio",
    "areas",
    "faq",
    "leads",
    "designs",
    "studio",
    "django_otp",
    "django_otp.plugins.otp_totp",
    "django_otp.plugins.otp_static",
    "axes",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.csp.ContentSecurityPolicyMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django_otp.middleware.OTPMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "axes.middleware.AxesMiddleware",  # must stay last
]

ROOT_URLCONF = "spbk.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.template.context_processors.csp",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
                "core.context_processors.site",
                "studio.context_processors.studio",
            ],
        },
    },
]

WSGI_APPLICATION = "spbk.wsgi.application"

DATABASES = {
    "default": dj_database_url.config(
        default="postgres://spbk:spbk@localhost:5433/spbk",
        conn_max_age=60,
        conn_health_checks=True,
    )
}

AUTHENTICATION_BACKENDS = [
    "axes.backends.AxesStandaloneBackend",  # lockout check first
    "django.contrib.auth.backends.ModelBackend",
]

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 10}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "en-gb"
TIME_ZONE = "Africa/Nairobi"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
STATICFILES_DIRS = [BASE_DIR / "static"]
MEDIA_URL = "/media/"
MEDIA_ROOT = Path(os.environ.get("MEDIA_ROOT", BASE_DIR / "media"))
# Lead files (survey PDFs, site photos): never under MEDIA_ROOT, never served by the web server.
PRIVATE_ROOT = Path(os.environ.get("PRIVATE_ROOT", BASE_DIR / "private"))

STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {
        "BACKEND": (
            "django.contrib.staticfiles.storage.StaticFilesStorage"
            if DEBUG
            else "core.storage.ViteAwareStaticFilesStorage"
        )
    },
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Files browsers expect at the site root (favicon.ico), served as-is by WhiteNoise.
WHITENOISE_ROOT = BASE_DIR / "public"

# Vite output has content hashes in its names: let browsers and Cloudflare cache it for a year.
WHITENOISE_IMMUTABLE_FILE_TEST = lambda path, url: url.startswith("/static/dist/assets/")  # noqa: E731

# Vite builds into backend/static/dist; in dev the Vite server serves the islands.
DJANGO_VITE = {
    "default": {
        "dev_mode": env_bool("DJANGO_VITE_DEV_MODE", DEBUG),
        "dev_server_port": 5173,
        "manifest_path": BASE_DIR / "static" / "dist" / "manifest.json",
        "static_url_prefix": "dist",
    }
}

REST_FRAMEWORK = {
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.AllowAny"],
    "DEFAULT_THROTTLE_RATES": {"leads": "20/hour", "designs": "60/hour"},
    # Behind Cloudflare + Caddy: one proxy hop adds X-Forwarded-For.
    "NUM_PROXIES": int(os.environ.get("NUM_PROXIES", "0")),
}

# Shared by every gunicorn worker (a per-process cache would multiply the lead rate limit by the
# worker count and let workers serve stale Site settings after a Studio edit). The table is made by
# core migration 0003, so no extra deploy step is needed.
CACHES = {"default": {"BACKEND": "django.core.cache.backends.db.DatabaseCache", "LOCATION": "spbk_cache"}}

PLAUSIBLE_DOMAIN = os.environ.get("PLAUSIBLE_DOMAIN", "")
PLAUSIBLE_SCRIPT = os.environ.get("PLAUSIBLE_SCRIPT", "https://plausible.io/js/script.tagged-events.js")

if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_CONTENT_TYPE_NOSNIFF = True
    SECURE_REFERRER_POLICY = "strict-origin-when-cross-origin"
    # HSTS is sent by Caddy (deploy/Caddyfile: one year), the one place for it. Django sends none,
    # so the two can never disagree. See deploy/README.md, "Security headers".
    SECURE_HSTS_SECONDS = 0



# --- Content-Security-Policy (Django's built-in middleware; policy in spbk/csp_policy.py) -----
CSP_POLICY = build_policy(
    vite_dev_origin=f"http://localhost:{DJANGO_VITE['default']['dev_server_port']}" if DJANGO_VITE["default"]["dev_mode"] else "",
    plausible_script=PLAUSIBLE_SCRIPT if PLAUSIBLE_DOMAIN else "",
    # Uploaded photos on another host (object storage / CDN), e.g. https://media.poolbuilders.co.ke
    media_host=os.environ.get("MEDIA_HOST", ""),
)
# Report-only until a week on staging shows no reports from normal use; then CSP_ENFORCE=1.
if env_bool("CSP_ENFORCE"):
    SECURE_CSP = CSP_POLICY
else:
    SECURE_CSP_REPORT_ONLY = CSP_POLICY

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "root": {"handlers": ["console"], "level": "INFO"},
}

# Set to 1 in production only once the firewall lets in nothing but Cloudflare.
TRUST_CF_CONNECTING_IP = env_bool("TRUST_CF_CONNECTING_IP")


# --- Studio (SPBK's admin) and the dev-team Django admin -----------------------------------
LOGIN_URL = "studio:login"
# Django admin lives at an unguessable path in production; only superusers can enter it.
ADMIN_PATH = os.environ.get("DJANGO_ADMIN_PATH", "dev-admin/").strip("/") + "/"
SESSION_COOKIE_AGE = 12 * 60 * 60  # Studio: 12 h, renewed while in use
SESSION_SAVE_EVERY_REQUEST = True
ADMIN_SESSION_AGE = 60 * 60  # Django admin: 1 h idle
STUDIO_TRUST_DEVICE_DAYS = 30
OTP_TOTP_ISSUER = "SPBK Studio"

# Lockout: 5 wrong passwords for a username from one IP → 15 minutes.
AXES_FAILURE_LIMIT = 5
AXES_COOLOFF_TIME = 0.25  # hours
AXES_LOCKOUT_PARAMETERS = [["username", "ip_address"]]
AXES_RESET_ON_SUCCESS = True
AXES_LOCKOUT_TEMPLATE = "studio/locked_out.html"
AXES_CLIENT_IP_CALLABLE = "studio.security.client_ip"

# Email (daily lead digest, Editor invites), Django 6.1 "mailers". The console mailer prints
# emails in the server log until a sending service (Brevo/Postmark/SES) is set up via SMTP.
_mail_backend = os.environ.get("EMAIL_BACKEND", "django.core.mail.backends.console.EmailBackend")
MAILERS = {
    "default": {
        "BACKEND": _mail_backend,
        "OPTIONS": (
            {
                "host": os.environ.get("EMAIL_HOST", ""),
                "port": int(os.environ.get("EMAIL_PORT", "587")),
                "username": os.environ.get("EMAIL_HOST_USER", ""),
                "password": os.environ.get("EMAIL_HOST_PASSWORD", ""),
                "use_tls": env_bool("EMAIL_USE_TLS", True),
                "timeout": 20,
            }
            if _mail_backend.endswith("smtp.EmailBackend")
            else {}
        ),
    }
}
DEFAULT_FROM_EMAIL = os.environ.get("DEFAULT_FROM_EMAIL", "SPBK Studio <studio@poolbuilders.co.ke>")
DIGEST_HOUR = 7  # 07:00 Africa/Nairobi
DIGEST_EXTRA_RECIPIENTS = env_list("DIGEST_EXTRA_RECIPIENTS")

# Uploaded photos: max size accepted from the phone (they are shrunk on the phone first).
STUDIO_MAX_UPLOAD_MB = 15
DATA_UPLOAD_MAX_MEMORY_SIZE = 20 * 1024 * 1024
FILE_UPLOAD_MAX_MEMORY_SIZE = 5 * 1024 * 1024
