from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.contrib.sitemaps.views import sitemap
from django.urls import include, path

from core.sitemaps import SITEMAPS
from core.views import csp_report, robots_txt

urlpatterns = [
    path(settings.ADMIN_PATH, admin.site.urls),
    path("studio/", include("studio.urls")),
    path("sitemap.xml", sitemap, {"sitemaps": SITEMAPS}, name="sitemap"),
    path("robots.txt", robots_txt),
    path("csp-report/", csp_report, name="csp_report"),
    path("", include("leads.urls")),
    path("", include("designs.urls")),
    path("", include("catalog.urls")),
    path("", include("portfolio.urls")),
    path("", include("areas.urls")),
    path("", include("core.urls")),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
